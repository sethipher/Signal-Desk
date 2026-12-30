import type { IndicatorDefinition } from "./types";
import { sma, ema } from "./averages";

export const simpleMovingAverage: IndicatorDefinition = {
  name: "Simple moving average",
  label: "SMA",
  params: [["Length", 20, 1, 2000]],
  multiLine: true,
  calculate(bars, params) {
    const close = bars.map(bar => bar.c);
    return params.map(length => sma(close, Number(length)));
  }
};

export const exponentialMovingAverage: IndicatorDefinition = {
  name: "Exponential moving average",
  label: "EMA",
  params: [["Length", 50, 1, 2000]],
  multiLine: true,
  calculate(bars, params) {
    const close = bars.map(bar => bar.c);
    return params.map(length => ema(close, Number(length)));
  }
};
