import type { Bar } from "@shared/types";
import type { Parameter, Study } from "@/model";
import { strategySignal } from "./strategies";

export interface StrategyResult {
  marks: Array<{ i: number; side: number }>;
  total: number;
  closed: number;
  wins: number;
  drawdown: number;
  open: boolean;
}

export const fee: Parameter = ["Fee (bps per fill)", 10, 0, 1000, .1];

export function backtest(bars: Bar[], study: Study): StrategyResult {
  const cost = Number(study.params.at(-1)) / 10000;
  const signal = strategySignal(bars, study);
  let cash = 1, units = 0, pending = 0, entryEquity = 0, closed = 0, wins = 0, peak = 1, drawdown = 0;
  const marks: StrategyResult["marks"] = [];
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
}

export function runBacktests(bars: Bar[], studies: Study[]) {
  return bars.length ? studies.map(study => backtest(bars, study)) : [];
}
