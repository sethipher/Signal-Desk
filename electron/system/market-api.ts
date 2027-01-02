import type {
  ActionResult,
  AlpacaCredentialsRequest,
  Bar,
  MarketBarsRequest,
  MarketBarsResponse,
  MarketCredentialsStatus,
  MarketStatus,
  MarketSymbol,
  MarketSymbolsResponse,
  MarketTrade,
  MarketTradesResponse,
} from "../../shared/types";
import { getAlpacaCredentials, getCredentialsStatus } from "./credentials-store";

interface MarketCredentials {
  key?: string;
  secret?: string;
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

const symbolPattern = /^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/;
const exchangeDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });
const day = 86400000;
const stockStart = Date.UTC(2016, 0, 1);
const cryptoStart = Date.UTC(2015, 0, 1);

const cache = new Map<string, CacheEntry<any>>();
const pending = new Map<string, Promise<any>>();

class DataError extends Error {}

async function getCredentials(): Promise<MarketCredentials> {
  const { key, secret } = await getAlpacaCredentials();
  return { key, secret };
}

const popularBases = [
  "BTC", "ETH", "SOL", "XRP", "DOGE", "ADA", "AVAX", "LINK", "LTC", "SUI",
  "DOT", "UNI", "BCH", "ATOM", "NEAR", "SHIB", "PEPE", "ARB", "OP", "AAVE",
  "XLM", "HBAR", "FIL", "APT", "BONK", "POL",
];
const popularRank = new Map(popularBases.map((base, index) => [base, index]));
const quoteRank = new Map([["USD", 0], ["USDC", 1], ["EUR", 2], ["GBP", 3], ["BTC", 4], ["ETH", 5]]);

interface CoinbaseProduct {
  id?: string;
  base_currency?: string;
  quote_currency?: string;
  display_name?: string;
  quote_increment?: string;
  status?: string;
  trading_disabled?: boolean;
  cancel_only?: boolean;
}

export function clearMarketCache(): void {
  for (const key of cache.keys()) {
    if (!key.includes("-") && key !== "coinbase:products") cache.delete(key);
  }
}

export async function getMarketCredentialsStatus(): Promise<ActionResult<MarketCredentialsStatus>> {
  return { ok: true, data: await getCredentialsStatus() };
}

export async function testAlpacaCredentials(override?: AlpacaCredentialsRequest): Promise<ActionResult> {
  const creds = override
    ? { key: override.keyId.trim(), secret: override.secretKey.trim() }
    : await getCredentials();
  if (!creds.key || !creds.secret) {
    return { ok: false, message: "Enter both an Alpaca Key ID and Secret Key." };
  }
  const end = Date.now() - 16 * 60000;
  const start = end - 14 * day;
  const params = new URLSearchParams({
    symbols: "AAPL",
    timeframe: "1Day",
    feed: "sip",
    adjustment: "split",
    sort: "desc",
    limit: "1",
    end: new Date(end).toISOString(),
    start: new Date(start).toISOString(),
  });
  try {
    await request("https://data.alpaca.markets/v2/stocks/bars?" + params, "Alpaca", {
      "APCA-API-KEY-ID": creds.key,
      "APCA-API-SECRET-KEY": creds.secret,
    });
    return { ok: true, message: "Connected to Alpaca Markets." };
  } catch (error) {
    const message = error instanceof DataError ? error.message : "Could not verify Alpaca API keys.";
    return { ok: false, message };
  }
}

async function request(url: string, provider: string, headers: Record<string, string> = {}): Promise<any> {
  let result: Response;
  try {
    result = await fetch(url, { headers, signal: AbortSignal.timeout(11000), redirect: "error" });
  } catch {
    throw new DataError(`Could not reach ${provider}. Check your connection and use Refresh to retry.`);
  }
  if (result.status === 429) throw new DataError(`${provider} rate limit reached. Wait a minute and retry.`);
  if (result.status === 401 || result.status === 403) {
    throw new DataError(`${provider} denied access. Check your provider credentials and entitlement.`);
  }
  if (!result.ok) throw new DataError(`${provider} returned HTTP ${result.status}. Check the ticker and try again.`);
  return result.json();
}

async function stockBars(
  symbol: string,
  interval: IntervalConfig,
  { key, secret }: MarketCredentials,
  before?: number
): Promise<MarketBarsResponse> {
  if (!key || !secret) throw new DataError("Add Alpaca API keys in Settings for U.S. stock history, or import CSV.");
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

async function cryptoBars(symbol: string, interval: IntervalConfig, before?: number): Promise<MarketBarsResponse> {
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

function cached<T>(key: string, duration: number, load: (now: number) => Promise<T>): Promise<T> {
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

export async function getMarketStatus(): Promise<ActionResult<MarketStatus>> {
  const { key, secret } = await getCredentials();
  return { ok: true, data: { stockConfigured: Boolean(key && secret) } };
}

export async function getMarketBars(request: MarketBarsRequest): Promise<ActionResult<MarketBarsResponse>> {
  const symbol = request?.symbol ?? "";
  const timeframe = request?.interval ?? "";
  const recent = Boolean(request?.recent);
  const before = request?.before;

  if (!symbolPattern.test(symbol)) {
    return { ok: false, message: "Invalid ticker." };
  }
  if (!Object.hasOwn(intervals, timeframe) || (recent && !symbol.includes("-"))) {
    return { ok: false, message: "Invalid ticker or candle interval." };
  }
  const interval = intervals[timeframe];
  if (
    before !== undefined &&
    (recent ||
      !Number.isSafeInteger(before) ||
      before <= 0 ||
      before > Date.now() ||
      (symbol.includes("-") && before % (interval.coinbase * 1000) !== 0))
  ) {
    return { ok: false, message: "Invalid history cursor." };
  }

  try {
    const key = `${symbol}:${timeframe}:${recent ? "recent" : before ?? "latest"}`;
    const data = await cached(key, recent ? 10000 : 45000, async now => {
      if (recent) {
        const step = interval.coinbase * 1000;
        const boundary = Math.floor(now / step) * step;
        return { bars: await coinbaseCandles(symbol, interval.coinbase, boundary - 3 * step, now) };
      }
      return symbol.includes("-")
        ? cryptoBars(symbol, interval, before)
        : stockBars(symbol, interval, await getCredentials(), before);
    });
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof DataError ? error.message : "Unexpected data or server error. Try refreshing.";
    return { ok: false, message };
  }
}

export async function getMarketTrades(symbol: string): Promise<ActionResult<MarketTradesResponse>> {
  if (!symbolPattern.test(symbol)) {
    return { ok: false, message: "Invalid ticker." };
  }
  if (!symbol.includes("-")) {
    return { ok: false, message: "Recent trades require a crypto pair." };
  }
  try {
    const trades: MarketTrade[] = await cached(`${symbol}:trades`, 1000, () =>
      request(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/trades?limit=1000`, "Coinbase")
    );
    return { ok: true, data: { trades } };
  } catch (error) {
    const message = error instanceof DataError ? error.message : "Unexpected data or server error. Try refreshing.";
    return { ok: false, message };
  }
}

export async function getMarketSymbols(force = false): Promise<ActionResult<MarketSymbolsResponse>> {
  if (force) cache.delete("coinbase:products");
  try {
    const data = await cached<MarketSymbolsResponse>("coinbase:products", 60 * 60 * 1000, async now => {
      const raw: CoinbaseProduct[] = await request("https://api.exchange.coinbase.com/products", "Coinbase");
      const symbols: MarketSymbol[] = [];
      for (const product of Array.isArray(raw) ? raw : []) {
        const id = typeof product.id === "string" ? product.id.toUpperCase() : "";
        const base = typeof product.base_currency === "string" ? product.base_currency.toUpperCase() : "";
        const quote = typeof product.quote_currency === "string" ? product.quote_currency.toUpperCase() : "";
        if (!id || !base || !quote || !symbolPattern.test(id)) continue;
        if (product.status !== "online" || product.trading_disabled || product.cancel_only) continue;
        const inc = Number(product.quote_increment);
        symbols.push({
          symbol: id,
          base,
          quote,
          displayName: typeof product.display_name === "string" && product.display_name ? product.display_name : `${base}/${quote}`,
          quoteIncrement: Number.isFinite(inc) && inc > 0 ? inc : undefined,
          source: "coinbase",
        });
      }
      symbols.sort((a, b) => {
        const qa = quoteRank.get(a.quote) ?? 99;
        const qb = quoteRank.get(b.quote) ?? 99;
        if (qa !== qb) return qa - qb;
        const pa = popularRank.get(a.base) ?? 999;
        const pb = popularRank.get(b.base) ?? 999;
        if (pa !== pb) return pa - pb;
        return a.symbol.localeCompare(b.symbol);
      });
      return { symbols, updatedAt: now };
    });
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof DataError ? error.message : "Could not load Coinbase pairs.";
    return { ok: false, message };
  }
}
