import type { Bar } from "@shared/types";
import type { Interval } from "@/model";

export const intervals: Record<Interval, number> = { "1s": 1, "1m": 60, "5m": 300, "15m": 900, "1H": 3600, "1D": 86400 };


export function isDemoBarTime(symbol: string, interval: Interval, time: number) {
  if (symbol.includes("-")) return true;
  const date = new Date(time);
  const day = date.getUTCDay();
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes();
  return day !== 0 && day !== 6 && (interval === "1D" || (minute >= 14 * 60 + 30 && minute < 21 * 60));
}

export function demo(symbol: string, interval: Interval, before?: Bar): Bar[] {
  const bases: Record<string, number> = { AAPL: 212, SPY: 578, NVDA: 129, "BTC-USD": 96500, "ETH-USD": 2900, "SOL-USD": 172, "XRP-USD": 1 };
  const base = bases[symbol] ?? 120;
  const seedText = symbol + interval + (before?.t ?? "");
  let seed = Array.from(seedText).reduce((n, char) => Math.imul(n ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const rng = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const step = intervals[interval] * 1000;
  const end = Date.UTC(2026, 10, 25, 16);
  const times = [];
  for (let t = before ? before.t - step : Math.floor(end / step) * step; times.length < 520; t -= step) {
    if (isDemoBarTime(symbol, interval, t)) times.push(t);
  }
  if (before) {
    let nextOpen = before.o;
    return times.map(t => {
      const c = nextOpen / (1 + (rng() - .5) * .006);
      const o = c * Math.exp((rng() - .5) * .029 + Math.log(base / c) * .008);
      const h = Math.max(o, c) * (1 + rng() * .008);
      const l = Math.min(o, c) * (1 - rng() * .008);
      nextOpen = o;
      return { t, o, h, l, c, v: Math.round((.2 + rng() + Math.abs(c / o - 1) * 70) * 170000) };
    }).reverse();
  }
  let last = base * .79;
  return times.reverse().map((t, i) => {
    const o = last * (1 + (rng() - .5) * .006);
    const c = o * (1 + .00065 + Math.sin(i / 19) * .003 + (rng() - .49) * .029);
    const h = Math.max(o, c) * (1 + rng() * .008);
    const l = Math.min(o, c) * (1 - rng() * .008);
    last = c;
    return { t, o, h, l, c, v: Math.round((.2 + rng() + Math.abs(c / o - 1) * 70) * 170000) };
  });
}

export function normalize(bars: Bar[]): Bar[] {
  const valid = bars.filter(bar =>
    [bar.t, bar.o, bar.h, bar.l, bar.c, bar.v].every(Number.isFinite) &&
    bar.l > 0 && bar.l <= Math.min(bar.o, bar.c) && bar.h >= Math.max(bar.o, bar.c) && bar.v >= 0);
  return [...new Map(valid.map(bar => [bar.t, bar])).values()].sort((a, b) => a.t - b.t);
}

export function parseCsv(text: string): Bar[] {
  const rows = text.trim().split(/\r?\n/).filter(row => row.trim()).map(row =>
    row.split(",").map(cell => cell.trim().replace(/^"|"$/g, "")));
  const headers = rows.shift()?.map(cell => cell.toLowerCase()) ?? [];
  const names = [["time", "date", "timestamp"], ["open", "o"], ["high", "h"], ["low", "l"], ["close", "c"], ["volume", "v"]];
  const positions = names.map(aliases => headers.findIndex(header => aliases.includes(header)));
  if (positions.includes(-1)) throw Error("CSV needs time, open, high, low, close and volume columns.");
  const bars = rows.map(row => {
    const [time, ...values] = positions.map(i => row[i]);
    const [o, h, l, c, v] = values.map(value => value ? Number(value) : NaN);
    const safeTime = /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(time) || /^\d{4}-\d\d-\d\d$/.test(time);
    return { t: safeTime ? Date.parse(time) : NaN, o, h, l, c, v };
  });
  const clean = normalize(bars);
  if (clean.length < 2 || clean.length !== bars.length) throw Error("CSV needs at least two valid candles with unique dates or timestamps and valid OHLCV values.");
  return clean;
}
