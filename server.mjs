import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const host = "127.0.0.1";
const port = Number(process.env.SIGNAL_DESK_PORT || 8765);
const alpacaKey = process.env.APCA_API_KEY_ID;
const alpacaSecret = process.env.APCA_API_SECRET_KEY;
const stockConfigured = Boolean(alpacaKey && alpacaSecret);
const intervals = {
  "1m": { coinbase: 60, alpaca: "1Min", days: 10 },
  "5m": { coinbase: 300, alpaca: "5Min", days: 25 },
  "15m": { coinbase: 900, alpaca: "15Min", days: 60 },
  "1H": { coinbase: 3600, alpaca: "1Hour", days: 120 },
  "1D": { coinbase: 86400, alpaca: "1Day", days: 1100 }
};
const files = {
  "/": ["index.html", "text/html"],
  "/index.html": ["index.html", "text/html"],
  "/tokens.css": ["tokens.css", "text/css"],
  "/desk.css": ["desk.css", "text/css"],
  "/engine.js": ["engine.js", "text/javascript"],
  "/desk.js": ["desk.js", "text/javascript"]
};
const cache = new Map();
const pending = new Map();
const exchangeDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });

class DataError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(url, provider, headers = {}) {
  let result;
  try {
    result = await fetch(url, { headers, signal: AbortSignal.timeout(11000), redirect: "error" });
  } catch {
    throw new DataError(502, `Could not reach ${provider}. Check your connection and use Refresh to retry.`);
  }
  if (result.status === 429) throw new DataError(429, `${provider} rate limit reached. Wait a minute and retry.`);
  if (result.status === 401 || result.status === 403) throw new DataError(403, `${provider} denied access. Check your provider credentials and entitlement.`);
  if (!result.ok) throw new DataError(502, `${provider} returned HTTP ${result.status}. Check the ticker and try again.`);
  return result.json();
}

async function stockBars(symbol, interval) {
  if (!stockConfigured) throw new DataError(503, "Add Alpaca API keys to the local server for U.S. stock history, or import CSV.");
  const end = Date.now() - 16 * 60000;
  const params = new URLSearchParams({
    symbols: symbol, timeframe: interval.alpaca, feed: "sip", adjustment: "split",
    sort: "desc", limit: "900", end: new Date(end).toISOString(),
    start: new Date(end - interval.days * 86400000).toISOString()
  });
  const history = await request("https://data.alpaca.markets/v2/stocks/bars?" + params, "Alpaca", {
    "APCA-API-KEY-ID": alpacaKey, "APCA-API-SECRET-KEY": alpacaSecret
  });
  return (history.bars?.[symbol] ?? []).map(bar => ({ ...bar, t: Date.parse(bar.t) }))
    .filter(bar => interval.alpaca === "1Day"
      ? exchangeDate.format(bar.t) !== exchangeDate.format(end)
      : bar.t + interval.coinbase * 1000 <= end);
}

async function cryptoBars(symbol, interval) {
  const step = interval.coinbase * 1000;
  const boundary = Math.floor(Date.now() / step) * step;
  const ranges = Array.from({ length: 3 }, (_, i) => {
    const end = boundary - i * step * 285;
    return { start: end - step * 285, end };
  });
  const chunks = await Promise.all(ranges.map(({ start, end }) => coinbaseCandles(symbol, interval.coinbase, start, end)));
  return chunks.flat();
}

async function coinbaseCandles(symbol, seconds, start, end) {
  const params = new URLSearchParams({
    granularity: String(seconds), start: new Date(start).toISOString(), end: new Date(end).toISOString()
  });
  const bars = await request(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/candles?${params}`, "Coinbase");
  return bars.filter(([t]) => t * 1000 >= start && t * 1000 < end)
    .map(([t, l, h, o, c, v]) => ({ t: t * 1000, l, h, o, c, v }));
}

async function getBars(symbol, timeframe, recentOnly = false) {
  const interval = intervals[timeframe];
  const key = symbol + ":" + timeframe + (recentOnly ? ":recent" : "");
  const now = Date.now();
  const recent = cache.get(key);
  if (recent && recent.until > now) return recent.bars;
  if (pending.has(key)) return pending.get(key);
  const step = interval.coinbase * 1000;
  const boundary = Math.floor(now / step) * step;
  const task = (recentOnly ? coinbaseCandles(symbol, interval.coinbase, boundary - 3 * step, now)
    : symbol.includes("-") ? cryptoBars(symbol, interval) : stockBars(symbol, interval)).then(bars => {
    for (const [id, entry] of cache) if (entry.until <= now) cache.delete(id);
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, { bars, until: now + (recentOnly ? 10000 : 45000) });
    return bars;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

const server = createServer(async (req, res) => {
  if (req.headers.host !== `${host}:${port}` && req.headers.host !== `localhost:${port}`) {
    return json(res, 403, { error: "Use the loopback address printed by the server." });
  }
  if (req.method !== "GET") return json(res, 405, { error: "Only GET is supported." });
  try {
    const url = new URL(req.url, `http://${host}:${port}`);
    if (url.pathname === "/api/status") return json(res, 200, { stockConfigured });
    if (url.pathname === "/api/bars") {
      if (req.headers["sec-fetch-site"] === "cross-site") return json(res, 403, { error: "Open Signal Desk locally." });
      const symbol = url.searchParams.get("symbol") ?? "";
      const interval = url.searchParams.get("interval");
      const recent = url.searchParams.get("recent") === "1";
      if (!/^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/.test(symbol) || !Object.hasOwn(intervals, interval) || (recent && !symbol.includes("-"))) {
        return json(res, 400, { error: "Invalid ticker or candle interval." });
      }
      return json(res, 200, { bars: await getBars(symbol, interval, recent) });
    }
    if (!Object.hasOwn(files, url.pathname)) return json(res, 404, { error: "Page not found." });
    const [file, type] = files[url.pathname];
    const data = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": type + "; charset=utf-8",
      "Content-Security-Policy": "default-src 'self'; connect-src 'self' wss://ws-feed.exchange.coinbase.com; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store"
    });
    res.end(data);
  } catch (error) {
    json(res, error.status ?? 500, { error: error.status ? error.message : "Unexpected data or server error. Try refreshing." });
  }
});

server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? "That local port is in use. Stop the previous server or set SIGNAL_DESK_PORT to another port." : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`Signal Desk is ready at http://${host}:${port}`));
