import type { Bar } from "@shared/types";
import type { Study, StudyDefinition } from "@/model";
import { ema, sma, rsi } from "../indicators/averages";
import { validateFastSlow } from "../indicators/types";

type Signal = (index: number, holding: boolean) => number;
interface StrategyDefinition extends StudyDefinition {
  signal(bars: Bar[], params: Study["params"]): Signal;
  validate?(params: Study["params"]): string | undefined;
  showParameter?(index: number, params: Study["params"]): boolean;
}

function crossover(mean: typeof sma | typeof ema): StrategyDefinition["signal"] {
  return (bars, params) => {
    const [fastLength, slowLength] = params.map(Number);
    const close = bars.map(bar => bar.c);
    const fast = mean(close, fastLength), slow = mean(close, slowLength);
    return index => {
      if (index < 1 || slow[index - 1] === null) return 0;
      if (Number(fast[index - 1]) <= Number(slow[index - 1]) && Number(fast[index]) > Number(slow[index])) return 1;
      if (Number(fast[index - 1]) >= Number(slow[index - 1]) && Number(fast[index]) < Number(slow[index])) return -1;
      return 0;
    };
  };
}

const breakout: StrategyDefinition = {
  name: "Range breakout",
  params: [["Entry lookback", 20, 2, 500], ["Exit lookback", 10, 2, 500]],
  signal(bars, params) {
    const [entry, exit] = params.map(Number);
    return index => {
      const close = bars[index].c;
      if (index >= entry && close > Math.max(...bars.slice(index - entry, index).map(bar => bar.h))) return 1;
      if (index >= exit && close < Math.min(...bars.slice(index - exit, index).map(bar => bar.l))) return -1;
      return 0;
    };
  }
};

function rule(bars: Bar[], close: number[], type: string | number, period: number, threshold: number): (index: number) => boolean {
  if (type === "above" || type === "below") {
    const mean = ema(close, period);
    return i => i > 0 && mean[i - 1] !== null && (type === "above"
      ? close[i - 1] <= Number(mean[i - 1]) && close[i] > Number(mean[i])
      : close[i - 1] >= Number(mean[i - 1]) && close[i] < Number(mean[i]));
  }
  if (type === "lowRsi" || type === "highRsi") {
    const values = rsi(close, period);
    return i => i > 0 && values[i - 1] !== null && (type === "lowRsi"
      ? Number(values[i - 1]) >= threshold && Number(values[i]) < threshold
      : Number(values[i - 1]) <= threshold && Number(values[i]) > threshold);
  }
  return i => {
    if (i < period) return false;
    const range = bars.slice(i - period, i);
    return type === "high" ? close[i] > Math.max(...range.map(bar => bar.h))
      : close[i] < Math.min(...range.map(bar => bar.l));
  };
}

export const strategies: Readonly<Record<string, StrategyDefinition | undefined>> = {
  cross: {
    name: "EMA crossover",
    params: [["Fast", 12, 1, 2000], ["Slow", 26, 2, 2000]],
    validate: validateFastSlow,
    signal: crossover(ema)
  },
  smaCross: {
    name: "SMA crossover",
    params: [["Fast", 20, 1, 2000], ["Slow", 50, 2, 2000]],
    validate: validateFastSlow,
    signal: crossover(sma)
  },
  reversion: {
    name: "RSI mean reversion",
    params: [["Length", 14, 2, 2000], ["Buy below", 30, 1, 98], ["Sell above", 65, 2, 99]],
    validate(params) {
      if (Number(params[1]) >= Number(params[2])) return "The buy threshold must be lower than the sell threshold.";
    },
    signal(bars, params) {
      const [length, buy, sell] = params.map(Number);
      const values = rsi(bars.map(bar => bar.c), length);
      return index => {
        const value = values[index];
        return value === null ? 0 : value <= buy ? 1 : value >= sell ? -1 : 0;
      };
    }
  },
  breakout,
  rules: {
    name: "Custom entry and exit",
    params: [
      ["Entry when", "above", { above: "Price crosses above EMA", high: "Price breaks range high", lowRsi: "RSI falls below threshold" }],
      ["Exit when", "below", { below: "Price crosses below EMA", low: "Price breaks range low", highRsi: "RSI rises above threshold" }],
      ["Entry lookback", 20, 2, 500], ["Exit lookback", 20, 2, 500],
      ["Entry RSI threshold", 30, 1, 99], ["Exit RSI threshold", 65, 1, 99]
    ],
    showParameter(index, params) {
      return (index !== 4 || params[0] === "lowRsi") && (index !== 5 || params[1] === "highRsi");
    },
    signal(bars, [entry, exit, entryPeriod, exitPeriod, entryThreshold, exitThreshold]) {
      const close = bars.map(bar => bar.c);
      const enter = rule(bars, close, entry, Number(entryPeriod), Number(entryThreshold));
      const leave = rule(bars, close, exit, Number(exitPeriod), Number(exitThreshold));
      return (index, holding) => holding ? (leave(index) ? -1 : 0) : (enter(index) ? 1 : 0);
    }
  }
};

export const strategySignal = (bars: Bar[], study: Study) =>
  (strategies[study.kind] ?? breakout).signal(bars, study.params);
