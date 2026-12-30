import { CandlestickSeries } from "lightweight-charts";
import type { IChartApi, MouseEventParams, Time } from "lightweight-charts";
import type { Bar, ForecastResult } from "@shared/types";
import { cssColor } from "@/model";
import { candle, utc } from "@/components/chart/chartData";
import { ForecastOverlay } from "./ForecastOverlay";

export function createForecastController(chart: IChartApi) {
  const forecastUp = cssColor("--study-1"), forecastDown = cssColor("--study-5"), forecastAccent = cssColor("--study-2");
  const forecast = chart.addSeries(CandlestickSeries, {
    upColor: forecastUp + "38",
    downColor: forecastDown + "38",
    borderVisible: true,
    borderUpColor: forecastUp,
    borderDownColor: forecastDown,
    wickUpColor: forecastUp + "cc",
    wickDownColor: forecastDown + "cc",
    priceLineVisible: false,
    lastValueVisible: false
  });
  const forecastOverlay = new ForecastOverlay(chart, forecastAccent);
  forecast.attachPrimitive(forecastOverlay);
  let result: ForecastResult | undefined;
  let visible = true;
  let overlayVisible = true;
  const scale = chart.timeScale();
  return {
    update(next: ForecastResult | undefined, show: boolean, showOverlay: boolean, displayed: Bar[]) {
      if (result === next && visible === show && overlayVisible === showOverlay) return;
      const changed = result !== next;
      const range = changed ? scale.getVisibleLogicalRange() : null;
      result = next;
      visible = show;
      overlayVisible = showOverlay;
      forecast.applyOptions({ visible: show });
      if (changed) forecast.setData(next?.bars.map(candle) ?? []);
      forecastOverlay.bars = show && showOverlay ? next?.bars ?? [] : [];
      forecastOverlay.requestUpdate?.();
      if (range) {
        const last = displayed.at(-1)?.t ?? 0;
        const future = show && next && range.to >= displayed.length - 1 ? next.bars.filter(bar => bar.t > last).length : 0;
        scale.setVisibleLogicalRange({ from: range.from, to: future ? Math.max(range.to, displayed.length + future) : range.to });
      }
    },
    hovered(event: MouseEventParams<Time>) {
      return visible && result && event.seriesData.get(forecast)
        ? result.bars.find(bar => utc(bar.t) === event.time) ?? null
        : null;
    },
    dispose() {
      forecast.detachPrimitive(forecastOverlay);
      chart.removeSeries(forecast);
    }
  };
}
