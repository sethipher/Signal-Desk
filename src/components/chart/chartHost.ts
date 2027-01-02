import type { Bar } from "@shared/types";
import type { Drawing } from "../../model";
import type { ChartProps, PanePosition } from "./chartTypes";
import { candle } from "./chartData";
import { createPlot } from "./chartInit";
import { createViewport } from "./viewport";
import { createCrosshair } from "./crosshair";
import { createDrawingsController } from "@/features/drawings/controller";
import { createIndicatorsController } from "@/features/indicators/controller";
import { createForecastController } from "@/features/forecast/controller";
import { createMarkersController } from "@/features/backtesting/markers";

function candlePriceFormat(bars: Bar[]) {
  const sample = bars.at(-1)?.c ?? 0;
  const abs = Math.abs(sample);
  if (abs > 0 && abs < 0.0001) return { type: "price" as const, precision: 8, minMove: 0.00000001 };
  if (abs > 0 && abs < 0.01) return { type: "price" as const, precision: 6, minMove: 0.000001 };
  if (abs > 0 && abs < 1) return { type: "price" as const, precision: 5, minMove: 0.00001 };
  return { type: "price" as const, precision: 2, minMove: 0.01 };
}

export function createChartHost(
  host: HTMLDivElement,
  props: ChartProps,
  getToolbar: () => HTMLDivElement | null,
  publish: { hover(bar: Bar | null): void; selection(drawing?: Drawing): void; panes(positions: PanePosition[]): void },
) {
  const latest = { current: props };
  let interval = props.interval;
  const { chart, candles } = createPlot(host, () => interval);
  const viewport = createViewport(chart);
  const forecast = createForecastController(chart);
  const markers = createMarkersController(candles);
  const drawings = createDrawingsController(chart, candles, host, latest, getToolbar, publish.selection);
  const indicators = createIndicatorsController(chart, host, publish.panes);
  let displayed: Bar[] = [];
  let previous: ChartProps | undefined;
  let previousForming: Bar | null = null;
  let previousPrecision = -1;
  const crosshair = createCrosshair(chart, candles, () => displayed, forecast.hovered, publish.hover);

  function sync(next: ChartProps, liveBar = next.market.getForming()) {
    latest.current = next;
    const last = previous;
    const datasetChanged = last?.market !== next.market;
    const historyChanged = datasetChanged || last?.bars !== next.bars;
    const studiesChanged = last?.indicators !== next.indicators;
    const reset = last?.reset !== next.reset;
    const formingChanged = historyChanged || previousForming !== liveBar;
    const projected = next.forecast?.status === "ready" ? next.forecast.result : undefined;
    const showProjection = next.forecastVisible !== false && next.showForecastIndicators !== false;
    const forming = liveBar && liveBar.t > (next.bars.at(-1)?.t ?? 0) ? liveBar : null;
    const replacedCandle = !historyChanged && formingChanged &&
      (!forming || forming.t < (displayed.at(-1)?.t ?? 0));

    viewport.begin(datasetChanged, next.historyError ? undefined : next.loadOlder);
    if (datasetChanged || reset) {
      crosshair.clear();
      drawings.clearHover();
    }
    if (last && last.layout !== next.layout) drawings.clearDraft();
    if (datasetChanged) {
      drawings.cancelDrag();
      drawings.clearDraft();
      drawings.select();
    }
    if (last?.interval !== next.interval) {
      interval = next.interval;
      chart.timeScale().applyOptions({ timeVisible: interval !== "1D", secondsVisible: interval === "1s" });
    }
    if (historyChanged || replacedCandle) {
      const bars = forming ? [...next.bars, forming] : next.bars;
      viewport.replace(displayed, bars);
      displayed = bars;
      if (bars.length) {
        const format = candlePriceFormat(bars);
        if (format.precision !== previousPrecision) {
          previousPrecision = format.precision;
          candles.applyOptions({ priceFormat: format });
        }
      }
      candles.setData(displayed.map(candle));
    } else if (formingChanged && forming) {
      if (displayed === next.bars) displayed = [...displayed];
      if (displayed.at(-1)?.t === forming.t) displayed[displayed.length - 1] = forming;
      else displayed.push(forming);
      candles.update(candle(forming));
      crosshair.updateForming(forming);
    }

    forecast.update(projected, next.forecastVisible !== false, next.showForecastOverlay !== false, displayed);
    if (studiesChanged) indicators.configure(next.indicators, showProjection);
    if (historyChanged || studiesChanged || replacedCandle) indicators.setHistory(next.bars);
    if (forming && (formingChanged || studiesChanged)) indicators.updateForming(forming, displayed);
    if (formingChanged || studiesChanged || last?.forecast !== next.forecast ||
        last?.showForecastIndicators !== next.showForecastIndicators || last?.forecastVisible !== next.forecastVisible) {
      indicators.project({ displayed, projected: projected?.bars ?? [], showProjection });
    }
    if (historyChanged || last?.tests !== next.tests) markers.update(next.bars, next.tests);
    if (formingChanged || last?.interval !== next.interval) drawings.updateData(displayed, interval);
    if (last?.drawings !== next.drawings) drawings.updateDrawings(next.drawings);
    if (last?.tool !== next.tool || last?.active !== next.active) drawings.updateTool();
    viewport.finish(next.historyReady, displayed.length, reset);
    previous = next;
    previousForming = liveBar;
  }

  return {
    sync, drawings,
    updateForming(market: ChartProps["market"]) {
      if (previous?.market === market && previous.bars === market.getSnapshot().bars) sync(previous);
    },
    dispose() {
      viewport.dispose();
      crosshair.dispose();
      drawings.dispose();
      indicators.dispose();
      markers.dispose();
      forecast.dispose();
      chart.remove();
    }
  };
}
