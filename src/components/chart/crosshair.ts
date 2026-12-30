import type { Bar } from "@shared/types";
import type { IChartApi, MouseEventParams, Time } from "lightweight-charts";
import type { CandleSeries } from "./chartTypes";

export function createCrosshair(
  chart: IChartApi, candles: CandleSeries,
  getBars: () => Bar[], getForecastBar: (event: MouseEventParams<Time>) => Bar | null,
  publish: (bar: Bar | null) => void,
) {
  let hover: Bar | null = null;
  function setHover(bar: Bar | null) {
    if (hover === bar) return;
    hover = bar;
    publish(bar);
  }
  const move = (event: MouseEventParams<Time>) => {
    const index = event.logical;
    const history = event.seriesData.get(candles) && index !== undefined ? getBars()[index] : undefined;
    setHover(history ?? getForecastBar(event));
  };
  chart.subscribeCrosshairMove(move);
  return {
    updateForming(bar: Bar) { if (hover?.t === bar.t) setHover(bar); },
    clear: () => setHover(null),
    dispose: () => chart.unsubscribeCrosshairMove(move)
  };
}
