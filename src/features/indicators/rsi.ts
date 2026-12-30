import type { IndicatorDefinition } from "./types";
import { rsi } from "./averages";

export const relativeStrength: IndicatorDefinition = {
  name: "RSI",
  label: "RSI",
  params: [["Length", 14, 2, 2000]],
  pane: "separate",
  calculate: (bars, [length]) => [rsi(bars.map(bar => bar.c), Number(length))]
};
