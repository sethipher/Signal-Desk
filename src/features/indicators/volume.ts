import type { IndicatorDefinition } from "./types";

export const volume: IndicatorDefinition = {
  name: "Volume",
  label: "Volume",
  params: [],
  pane: "separate",
  legend: "hidden",
  series: "histogram",
  pointColor: (bar, up, down) => (bar.c >= bar.o ? up : down) + "80",
  latest: bar => bar.v,
  calculate: bars => [bars.map(bar => bar.v)]
};
