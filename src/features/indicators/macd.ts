import type { IndicatorDefinition } from "./types";
import { LineStyle } from "lightweight-charts";
import { ema } from "./averages";
import { validateFastSlow } from "./types";

export const macd: IndicatorDefinition = {
  name: "MACD",
  label: "MACD",
  params: [["Fast", 12, 1, 2000], ["Slow", 26, 2, 2000], ["Signal", 9, 1, 2000]],
  pane: "separate",
  lineStyles: [LineStyle.Solid, LineStyle.Dashed],
  validate: validateFastSlow,
  calculate(bars, params) {
    const [fastLength, slowLength, signalLength] = params.map(Number);
    const close = bars.map(bar => bar.c);
    const fast = ema(close, fastLength), slow = ema(close, slowLength);
    const line = slow.map((value, index) => value === null ? null : Number(fast[index]) - value);
    return [line, ema(line, signalLength)];
  }
};
