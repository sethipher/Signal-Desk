import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

export interface MarketCredentials {
  key?: string;
  secret?: string;
}

export interface MarketApiServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

interface Bar {
  t: number;
  l: number;
  h: number;
  o: number;
  c: number;
  v: number;
}

interface BarsPage {
  bars: Bar[];
  before?: number | null;
}

interface IntervalConfig {
  coinbase: number;
  alpaca: string;
  days: number;
}

interface CacheEntry<T> {
  page: T;
  until: number;
}

const intervals: Record<string, IntervalConfig> = {
  "1m": { coinbase: 60, alpaca: "1Min", days: 10 },
  "5m": { coinbase: 300, alpaca: "5Min", days: 25 },
  "15m": { coinbase: 900, alpaca: "15Min", days: 60 },
  "1H": { coinbase: 3600, alpaca: "1Hour", days: 120 },
  "1D": { coinbase: 86400, alpaca: "1Day", days: 1100 },
};

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const exchangeDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });
const day = 86400000;
const stockStart = Date.UTC(2016, 0, 1);
const cryptoStart = Date.UTC(2015, 0, 1);
const defaultPort = 27865;

class DataError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(url: string, provider: string, headers: Record<string, string> = {}): Promise<any> {
  let result: Response;
  try {
    result = await fetch(url, { headers, signal: AbortSignal.timeout(11000), redirect: "error" });
  } catch {
    throw new DataError(502, `Could not reach ${provider}. Check your connection and use Refresh to retry.`);
  }
  if (result.status === 429) throw new DataError(429, `${provider} rate limit reached. Wait a minute and retry.`);
  if (result.status === 401 || result.status === 403) {
    throw new DataError(403, `${provider} denied access. Check your provider credentials and entitlement.`);
  }
  if (!result.ok) throw new DataError(502, `${provider} returned HTTP ${result.status}. Check the ticker and try again.`);
  return result.json();
}

async function stockBars(
  symbol: string,
  interval: IntervalConfig,
  { key, secret }: MarketCredentials,
  before?: number
): Promise<BarsPage> {
  if (!key || !secret) throw new DataError(503, "Add Alpaca API keys for U.S. stock history, or import CSV.");
  const end = before === undefined ? Date.now() - 16 * 60000 : before - 1;
  if (end < stockStart) return { bars: [], before: null };
  const start = before === undefined ? Math.max(stockStart, end - interval.days * day) : stockStart;
  const params = new URLSearchParams({
    symbols: symbol,
    timeframe: interval.alpaca,
    feed: "sip",
    adjustment: "split",
    sort: "desc",
    limit: "900",
    end: new Date(end).toISOString(),
    start: new Date(start).toISOString(),
  });
  const history = await request("https://data.alpaca.markets/v2/stocks/bars?" + params, "Alpaca", {
    "APCA-API-KEY-ID": key,
    "APCA-API-SECRET-KEY": secret,
  });
  const raw: Array<Omit<Bar, "t"> & { t: string }> = history.bars?.[symbol] ?? [];
  const bars = raw
    .map(bar => ({ ...bar, t: Date.parse(bar.t) }))
    .filter(bar =>
      before !== undefined
        ? bar.t < before
        : interval.alpaca === "1Day"
          ? exchangeDate.format(bar.t) !== exchangeDate.format(end)
          : bar.t + interval.coinbase * 1000 <= end
    );
  const oldest = bars.length ? Math.min(...bars.map(bar => bar.t)) : start;
  return { bars, before: oldest > stockStart ? oldest : null };
}

async function coinbaseCandles(symbol: string, seconds: number, start: number, end: number): Promise<Bar[]> {
  const params = new URLSearchParams({
    granularity: String(seconds),
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
  });
  const bars: number[][] = await request(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/candles?${params}`,
    "Coinbase"
  );
  return bars
    .filter(([t]) => t * 1000 >= start && t * 1000 < end)
    .map(([t, l, h, o, c, v]) => ({ t: t * 1000, l, h, o, c, v }));
}

async function cryptoBars(symbol: string, interval: IntervalConfig, before?: number): Promise<BarsPage> {
  const step = interval.coinbase * 1000;
  const boundary = before ?? Math.floor(Date.now() / step) * step;
  if (boundary <= cryptoStart) return { bars: [], before: null };
  const ranges = Array.from({ length: 3 }, (_, i) => {
    const end = boundary - i * step * 285;
    return { start: Math.max(cryptoStart, end - step * 285), end };
  }).filter(({ start, end }) => start < end);
  const chunks = await Promise.all(
    ranges.map(({ start, end }) => coinbaseCandles(symbol, interval.coinbase, start, end))
  );
  const bars = chunks.flat();
  const start = ranges.at(-1)!.start;
  if (start <= cryptoStart) return { bars, before: null };
  if (bars.length || before === undefined || step === day) return { bars, before: start };

  // Skip long gaps with daily candles before resuming at the requested interval.
  const probeEnd = Math.ceil(start / day) * day;
  const probeStart = Math.max(cryptoStart, probeEnd - 285 * day);
  const daily = await coinbaseCandles(symbol, day / 1000, probeStart, probeEnd);
  const lastDay = Math.max(...daily.map(bar => bar.t));
  return { bars, before: daily.length ? Math.min(start, lastDay + day) : probeStart };
}

function cached<T>(
  key: string,
  duration: number,
  cache: Map<string, CacheEntry<any>>,
  pending: Map<string, Promise<any>>,
  load: (now: number) => Promise<T>
): Promise<T> {
  const now = Date.now();
  const recent = cache.get(key);
  if (recent && recent.until > now) return Promise.resolve(recent.page as T);
  if (pending.has(key)) return pending.get(key) as Promise<T>;
  const task = load(now)
    .then(page => {
      for (const [id, entry] of cache) {
        if (entry.until <= now) cache.delete(id);
      }
      if (cache.size >= 128) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, { page, until: now + duration });
      return page;
    })
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

function getBars(
  symbol: string,
  timeframe: string,
  recentOnly: boolean,
  before: number | undefined,
  credentials: MarketCredentials,
  cache: Map<string, CacheEntry<any>>,
  pending: Map<string, Promise<any>>
): Promise<BarsPage> {
  const interval = intervals[timeframe];
  const key = `${symbol}:${timeframe}:${recentOnly ? "recent" : before ?? "latest"}`;
  return cached(key, recentOnly ? 10000 : 45000, cache, pending, async now => {
    if (recentOnly) {
      const step = interval.coinbase * 1000;
      const boundary = Math.floor(now / step) * step;
      return { bars: await coinbaseCandles(symbol, interval.coinbase, boundary - 3 * step, now) };
    }
    return symbol.includes("-")
      ? cryptoBars(symbol, interval, before)
      : stockBars(symbol, interval, credentials, before);
  });
}

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

export function createMarketApi(credentials: MarketCredentials = {}) {
  const stockConfigured = Boolean(credentials.key && credentials.secret);
  const cache = new Map<string, CacheEntry<any>>();
  const pending = new Map<string, Promise<any>>();

  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/")) return next();
    if (req.method !== "GET") return json(res, 405, { error: "Only GET is supported." });
    if (req.headers["sec-fetch-site"] === "cross-site") return json(res, 403, { error: "Open Signal Desk locally." });
    if (url.pathname === "/api/status") return json(res, 200, { stockConfigured });
    if (url.pathname !== "/api/bars" && url.pathname !== "/api/trades") {
      return json(res, 404, { error: "API route not found." });
    }
    try {
      const symbol = url.searchParams.get("symbol") ?? "";
      if (!/^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/.test(symbol)) {
        return json(res, 400, { error: "Invalid ticker." });
      }
      if (url.pathname === "/api/trades") {
        if (!symbol.includes("-")) return json(res, 400, { error: "Recent trades require a crypto pair." });
        const trades = await cached(`${symbol}:trades`, 1000, cache, pending, () =>
          request(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/trades?limit=1000`, "Coinbase")
        );
        return json(res, 200, { trades });
      }
      const interval = url.searchParams.get("interval") ?? "";
      const recent = url.searchParams.get("recent") === "1";
      if (!Object.hasOwn(intervals, interval) || (recent && !symbol.includes("-"))) {
        return json(res, 400, { error: "Invalid ticker or candle interval." });
      }
      const cursor = url.searchParams.get("before");
      const before = cursor === null ? undefined : Number(cursor);
      if (
        before !== undefined &&
        (recent ||
          !Number.isSafeInteger(before) ||
          before <= 0 ||
          before > Date.now() ||
          (symbol.includes("-") && before % (intervals[interval].coinbase * 1000) !== 0))
      ) {
        return json(res, 400, { error: "Invalid history cursor." });
      }
      return json(res, 200, await getBars(symbol, interval, recent, before, credentials, cache, pending));
    } catch (error) {
      const status = error instanceof DataError ? error.status : 500;
      const message = error instanceof DataError ? error.message : "Unexpected data or server error. Try refreshing.";
      return json(res, status, { error: message });
    }
  };
}

function serveStatic(staticDir: string, req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  let decodedPath = "/";
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }

  const root = resolve(staticDir);
  const relative = normalize(decodedPath).replace(/^(\.\.(\/|\\|$))+/, "");
  let target = resolve(join(root, relative === "/" ? "index.html" : relative));
  if (target !== root && !target.startsWith(root + sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  if (!existsSync(target) || statSync(target).isDirectory()) {
    target = join(root, "index.html");
  }
  if (!existsSync(target)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const ext = extname(target).toLowerCase();
  res.writeHead(200, {
    "Content-Type": mimeTypes[ext] ?? "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=31536000, immutable",
  });
  createReadStream(target).pipe(res);
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      const addr = server.address();
      if (addr && typeof addr === "object") resolvePort(addr.port);
      else reject(new Error("Market API server did not expose a port."));
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

export async function startMarketApiServer(
  options: {
    credentials?: MarketCredentials;
    staticDir?: string;
    port?: number;
  } = {}
): Promise<MarketApiServer> {
  const credentials = options.credentials ?? {
    key: process.env.APCA_API_KEY_ID,
    secret: process.env.APCA_API_SECRET_KEY,
  };
  const handler = createMarketApi(credentials);
  const server = createServer((req, res) => {
    void handler(req, res, () => {
      if (options.staticDir) {
        serveStatic(options.staticDir, req, res);
      } else {
        json(res, 404, { error: "API route not found." });
      }
    });
  });

  const preferred = options.port ?? defaultPort;
  let boundPort: number;
  try {
    boundPort = await listen(server, preferred);
  } catch (error) {
    if (preferred !== 0 && (error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      boundPort = await listen(server, 0);
    } else {
      throw error;
    }
  }

  return {
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}/`,
    close: () =>
      new Promise<void>((resolveClose, reject) => {
        server.close(error => (error ? reject(error) : resolveClose()));
      }),
  };
}
