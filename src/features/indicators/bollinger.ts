import type { IndicatorDefinition } from "./types";
import { LineStyle } from "lightweight-charts";
import { sma } from "./averages";

export const bollinger: IndicatorDefinition = {
  name: "Bollinger Bands",
  label: "Bands",
  params: [["Length", 20, 2, 2000], ["Deviation", 2, .1, 10, .1]],
  lineStyles: [LineStyle.Solid, LineStyle.Dashed, LineStyle.Solid],
  calculate(bars, params) {
    const [length, deviation] = params.map(Number);
    const close = bars.map(bar => bar.c);
    const mean = sma(close, length);
    const deviations = mean.map((average, i) => {
      if (average === null) return 0;
      let squares = 0;
      for (let j = i - length + 1; j <= i; j++) squares += (close[j] - average) ** 2;
      return deviation * Math.sqrt(squares / length);
    });
    return [mean.map((value, i) => value === null ? null : value + deviations[i]),
      mean, mean.map((value, i) => value === null ? null : value - deviations[i])];
  }
};
