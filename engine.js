"use strict";

const DeskEngine = (() => {
  const intervals = { "1s": 1, "1m": 60, "5m": 300, "15m": 900, "1H": 3600, "1D": 86400 };
  const indicators = {
    sma: { name: "Simple moving average", label: "SMA", params: [["Length", 20, 1, 2000]] },
    ema: { name: "Exponential moving average", label: "EMA", params: [["Length", 50, 1, 2000]] },
    boll: { name: "Bollinger Bands", label: "Bands", params: [["Length", 20, 2, 2000], ["Deviation", 2, .1, 10, .1]] },
    rsi: { name: "Relative strength index", label: "RSI", params: [["Length", 14, 2, 2000]] },
    macd: { name: "MACD", label: "MACD", params: [["Fast", 12, 1, 2000], ["Slow", 26, 2, 2000], ["Signal", 9, 1, 2000]] },
    volume: { name: "Volume", label: "Volume", params: [] }
  };
  const strategies = {
    cross: { name: "EMA crossover", params: [["Fast", 12, 1, 2000], ["Slow", 26, 2, 2000]] },
    smaCross: { name: "SMA crossover", params: [["Fast", 20, 1, 2000], ["Slow", 50, 2, 2000]] },
    reversion: { name: "RSI mean reversion", params: [["Length", 14, 2, 2000], ["Buy below", 30, 1, 98], ["Sell above", 65, 2, 99]] },
    breakout: { name: "Range breakout", params: [["Entry lookback", 20, 2, 500], ["Exit lookback", 10, 2, 500]] },
    rules: { name: "Custom entry and exit", params: [
      ["Entry when", "above", { above: "Price crosses above EMA", high: "Price breaks range high", lowRsi: "RSI falls below threshold" }],
      ["Exit when", "below", { below: "Price crosses below EMA", low: "Price breaks range low", highRsi: "RSI rises above threshold" }],
      ["Entry lookback", 20, 2, 500], ["Exit lookback", 20, 2, 500],
      ["Entry RSI threshold", 30, 1, 99], ["Exit RSI threshold", 65, 1, 99]
    ] }
  };
  const fee = ["Fee (bps per fill)", 10, 0, 1000, .1];

  function sma(values, period) {
    let sum = 0;
    return values.map((value, i) => {
      sum += value;
      if (i >= period) sum -= values[i - period];
      return i >= period - 1 ? sum / period : null;
    });
  }

  function ema(values, period) {
    let current = null, count = 0, sum = 0;
    return values.map(value => {
      if (value === null) return null;
      if (current !== null) current += 2 / (period + 1) * (value - current);
      else {
        sum += value;
        if (++count === period) current = sum / period;
      }
      return current;
    });
  }

  function rsi(values, period) {
    let gain = 0, loss = 0;
    return values.map((value, i) => {
      if (i === 0) return null;
      const delta = value - values[i - 1];
      const up = Math.max(0, delta), down = Math.max(0, -delta);
      if (i <= period) {
        gain += up / period;
        loss += down / period;
      } else {
        gain = (gain * (period - 1) + up) / period;
        loss = (loss * (period - 1) + down) / period;
      }
      if (i < period) return null;
      if (loss === 0) return gain === 0 ? 50 : 100;
      return 100 - 100 / (1 + gain / loss);
    });
  }

  function series(bars, { kind, params }) {
    const close = bars.map(bar => bar.c);
    const [a, b, c] = params;
    switch (kind) {
      case "sma": return params.map(length => sma(close, Number(length)));
      case "ema": return params.map(length => ema(close, Number(length)));
      case "rsi": return [rsi(close, a)];
      case "volume": return [bars.map(bar => bar.v)];
      case "boll": {
        const mean = sma(close, a);
        const deviations = mean.map((average, i) => {
          if (average === null) return null;
          let squares = 0;
          for (let j = i - a + 1; j <= i; j++) squares += (close[j] - average) ** 2;
          return b * Math.sqrt(squares / a);
        });
        return [mean.map((m, i) => m === null ? null : m + deviations[i]),
          mean, mean.map((m, i) => m === null ? null : m - deviations[i])];
      }
      case "macd": {
        const fast = ema(close, a), slow = ema(close, b);
        const line = slow.map((v, i) => v === null ? null : fast[i] - v);
        return [line, ema(line, c)];
      }
      default: return [];
    }
  }

  function backtest(bars, { kind, params }) {
    const [a, b, c] = params;
    const cost = params.at(-1) / 10000;
    const close = bars.map(bar => bar.c);
    let signal;
    if (kind === "rules") {
      const [entry, exit, entryPeriod, exitPeriod, entryThreshold, exitThreshold] = params;
      const entryRule = rule(entry, entryPeriod, entryThreshold);
      const exitRule = rule(exit, exitPeriod, exitThreshold);
      signal = (i, holding) => holding ? (exitRule(i) ? -1 : 0) : (entryRule(i) ? 1 : 0);
    } else if (kind === "cross" || kind === "smaCross") {
      const mean = kind === "cross" ? ema : sma;
      const fast = mean(close, a), slow = mean(close, b);
      signal = i => {
        if (i < 1 || slow[i - 1] === null) return 0;
        if (fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) return 1;
        if (fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) return -1;
        return 0;
      };
    } else if (kind === "reversion") {
      const values = rsi(close, a);
      signal = i => values[i] === null ? 0 : values[i] <= b ? 1 : values[i] >= c ? -1 : 0;
    } else {
      signal = i => {
        if (i >= a && close[i] > Math.max(...bars.slice(i - a, i).map(bar => bar.h))) return 1;
        if (i >= b && close[i] < Math.min(...bars.slice(i - b, i).map(bar => bar.l))) return -1;
        return 0;
      };
    }
    let cash = 1, units = 0, pending = 0, entryEquity = 0, closed = 0, wins = 0, peak = 1, drawdown = 0;
    const marks = [];
    bars.forEach((bar, i) => {
      if (pending === 1 && units === 0) {
        entryEquity = cash;
        units = cash / (bar.o * (1 + cost));
        cash = 0;
        marks.push({ i, side: 1 });
      } else if (pending === -1 && units > 0) {
        cash = units * bar.o * (1 - cost);
        units = 0;
        closed++;
        if (cash > entryEquity) wins++;
        marks.push({ i, side: -1 });
      }
      const equity = cash + units * bar.c;
      peak = Math.max(peak, equity);
      drawdown = Math.max(drawdown, 1 - equity / peak);
      pending = signal(i, units > 0);
    });
    const final = cash + units * (bars.at(-1)?.c ?? 0);
    return { marks, total: (final - 1) * 100, closed, wins, drawdown: drawdown * 100, open: units > 0 };

    function rule(type, period, threshold) {
      if (type === "above" || type === "below") {
        const mean = ema(close, period);
        return i => i > 0 && mean[i - 1] !== null && (type === "above"
          ? close[i - 1] <= mean[i - 1] && close[i] > mean[i]
          : close[i - 1] >= mean[i - 1] && close[i] < mean[i]);
      }
      if (type === "lowRsi" || type === "highRsi") {
        const values = rsi(close, period);
        return i => i > 0 && values[i - 1] !== null && (type === "lowRsi"
          ? values[i - 1] >= threshold && values[i] < threshold
          : values[i - 1] <= threshold && values[i] > threshold);
      }
      return i => {
        if (i < period) return false;
        const range = bars.slice(i - period, i);
        return type === "high" ? close[i] > Math.max(...range.map(bar => bar.h))
          : close[i] < Math.min(...range.map(bar => bar.l));
      };
    }
  }

  function isDemoBarTime(symbol, interval, time) {
    if (symbol.includes("-")) return true;
    const date = new Date(time);
    const day = date.getUTCDay();
    const minute = date.getUTCHours() * 60 + date.getUTCMinutes();
    return day !== 0 && day !== 6 && (interval === "1D" || (minute >= 14 * 60 + 30 && minute < 21 * 60));
  }

  function demo(symbol, interval, before) {
    const bases = { AAPL: 212, SPY: 578, NVDA: 129, "BTC-USD": 96500, "ETH-USD": 2900, "SOL-USD": 172, "XRP-USD": 1 };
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

  function normalize(bars) {
    const valid = bars.filter(bar =>
      [bar.t, bar.o, bar.h, bar.l, bar.c, bar.v].every(Number.isFinite) &&
      bar.l > 0 && bar.l <= Math.min(bar.o, bar.c) && bar.h >= Math.max(bar.o, bar.c) && bar.v >= 0);
    return [...new Map(valid.map(bar => [bar.t, bar])).values()].sort((a, b) => a.t - b.t);
  }

  function parseCsv(text) {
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

  return { intervals, indicators, strategies, fee, series, backtest, demo, isDemoBarTime, normalize, parseCsv };
})();

export default DeskEngine;
