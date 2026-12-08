const intervals = {
  "1m": { coinbase: 60, alpaca: "1Min", days: 10 },
  "5m": { coinbase: 300, alpaca: "5Min", days: 25 },
  "15m": { coinbase: 900, alpaca: "15Min", days: 60 },
  "1H": { coinbase: 3600, alpaca: "1Hour", days: 120 },
  "1D": { coinbase: 86400, alpaca: "1Day", days: 1100 }
};
const exchangeDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });
const day = 86400000;
const stockStart = Date.UTC(2016, 0, 1);
const cryptoStart = Date.UTC(2015, 0, 1);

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

async function stockBars(symbol, interval, { key, secret }, before) {
  if (!key || !secret) throw new DataError(503, "Add Alpaca API keys for U.S. stock history, or import CSV.");
  const end = before === undefined ? Date.now() - 16 * 60000 : before - 1;
  if (end < stockStart) return { bars: [], before: null };
  const start = before === undefined ? Math.max(stockStart, end - interval.days * day) : stockStart;
  const params = new URLSearchParams({
    symbols: symbol, timeframe: interval.alpaca, feed: "sip", adjustment: "split",
    sort: "desc", limit: "900", end: new Date(end).toISOString(),
    start: new Date(start).toISOString()
  });
  const history = await request("https://data.alpaca.markets/v2/stocks/bars?" + params, "Alpaca", {
    "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret
  });
  const bars = (history.bars?.[symbol] ?? []).map(bar => ({ ...bar, t: Date.parse(bar.t) }))
    .filter(bar => before !== undefined ? bar.t < before : interval.alpaca === "1Day"
      ? exchangeDate.format(bar.t) !== exchangeDate.format(end)
      : bar.t + interval.coinbase * 1000 <= end);
  const oldest = bars.length ? Math.min(...bars.map(bar => bar.t)) : start;
  return { bars, before: oldest > stockStart ? oldest : null };
}

async function cryptoBars(symbol, interval, before) {
  const step = interval.coinbase * 1000;
  const boundary = before ?? Math.floor(Date.now() / step) * step;
  if (boundary <= cryptoStart) return { bars: [], before: null };
  const ranges = Array.from({ length: 3 }, (_, i) => {
    const end = boundary - i * step * 285;
    return { start: Math.max(cryptoStart, end - step * 285), end };
  }).filter(({ start, end }) => start < end);
  const chunks = await Promise.all(ranges.map(({ start, end }) => coinbaseCandles(symbol, interval.coinbase, start, end)));
  const bars = chunks.flat();
  const start = ranges.at(-1).start;
  if (start <= cryptoStart) return { bars, before: null };
  if (bars.length || before === undefined || step === day) return { bars, before: start };

  // Skip long gaps with daily candles before resuming at the requested interval.
  const probeEnd = Math.ceil(start / day) * day;
  const probeStart = Math.max(cryptoStart, probeEnd - 285 * day);
  const daily = await coinbaseCandles(symbol, day / 1000, probeStart, probeEnd);
  const lastDay = Math.max(...daily.map(bar => bar.t));
  return { bars, before: daily.length ? Math.min(start, lastDay + day) : probeStart };
}

async function coinbaseCandles(symbol, seconds, start, end) {
  const params = new URLSearchParams({
    granularity: String(seconds), start: new Date(start).toISOString(), end: new Date(end).toISOString()
  });
  const bars = await request(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/candles?${params}`, "Coinbase");
  return bars.filter(([t]) => t * 1000 >= start && t * 1000 < end)
    .map(([t, l, h, o, c, v]) => ({ t: t * 1000, l, h, o, c, v }));
}

function cached(key, duration, cache, pending, load) {
  const now = Date.now();
  const recent = cache.get(key);
  if (recent && recent.until > now) return recent.page;
  if (pending.has(key)) return pending.get(key);
  const task = load(now).then(page => {
    for (const [id, entry] of cache) if (entry.until <= now) cache.delete(id);
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, { page, until: now + duration });
    return page;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

function getBars(symbol, timeframe, recentOnly, before, credentials, cache, pending) {
  const interval = intervals[timeframe];
  const key = `${symbol}:${timeframe}:${recentOnly ? "recent" : before ?? "latest"}`;
  return cached(key, recentOnly ? 10000 : 45000, cache, pending, async now => {
    if (recentOnly) {
      const step = interval.coinbase * 1000;
      const boundary = Math.floor(now / step) * step;
      return { bars: await coinbaseCandles(symbol, interval.coinbase, boundary - 3 * step, now) };
    }
    return symbol.includes("-") ? cryptoBars(symbol, interval, before) : stockBars(symbol, interval, credentials, before);
  });
}

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

export function createMarketApi(credentials) {
  const stockConfigured = Boolean(credentials.key && credentials.secret);
  const cache = new Map();
  const pending = new Map();
  return async (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/")) return next();
    if (req.method !== "GET") return json(res, 405, { error: "Only GET is supported." });
    if (req.headers["sec-fetch-site"] === "cross-site") return json(res, 403, { error: "Open Signal Desk locally." });
    if (url.pathname === "/api/status") return json(res, 200, { stockConfigured });
    if (url.pathname !== "/api/bars" && url.pathname !== "/api/trades") return json(res, 404, { error: "API route not found." });
    try {
      const symbol = url.searchParams.get("symbol") ?? "";
      if (!/^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/.test(symbol)) return json(res, 400, { error: "Invalid ticker." });
      if (url.pathname === "/api/trades") {
        if (!symbol.includes("-")) return json(res, 400, { error: "Recent trades require a crypto pair." });
        const trades = await cached(`${symbol}:trades`, 1000, cache, pending, () =>
          request(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/trades?limit=1000`, "Coinbase"));
        return json(res, 200, { trades });
      }
      const interval = url.searchParams.get("interval");
      const recent = url.searchParams.get("recent") === "1";
      if (!Object.hasOwn(intervals, interval) || (recent && !symbol.includes("-"))) {
        return json(res, 400, { error: "Invalid ticker or candle interval." });
      }
      const cursor = url.searchParams.get("before");
      const before = cursor === null ? undefined : Number(cursor);
      if (before !== undefined && (recent || !Number.isSafeInteger(before) || before <= 0 || before > Date.now()
        || (symbol.includes("-") && before % (intervals[interval].coinbase * 1000) !== 0))) {
        return json(res, 400, { error: "Invalid history cursor." });
      }
      return json(res, 200, await getBars(symbol, interval, recent, before, credentials, cache, pending));
    } catch (error) {
      return json(res, error.status ?? 500, { error: error.status ? error.message : "Unexpected data or server error. Try refreshing." });
    }
  };
}
