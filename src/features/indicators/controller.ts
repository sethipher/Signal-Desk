import { HistogramSeries, LineSeries, LineStyle } from "lightweight-charts";
import type { IChartApi, ISeriesApi, Time } from "lightweight-charts";
import type { Bar } from "@shared/types";
import { calculateIndicator, indicators as registry, isMultiLineIndicator, assignIndicatorPanes } from "./registry";
import { cssColor, studyToken } from "@/model";
import type { Study } from "../../model";
import type { PanePosition } from "@/components/chart/chartTypes";
import { utc } from "@/components/chart/chartData";

type Subplot = { series: ISeriesApi<"Line"> | ISeriesApi<"Histogram">; study: Study; line: number };

function withAlpha(color: string, alphaHex: string) {
  const hex = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) return hex + alphaHex;
  if (/^#[0-9a-f]{8}$/i.test(hex)) return hex.slice(0, 7) + alphaHex;
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}${alphaHex}`;
  }
  return color;
}

function syncForecastStudies(forecastStudies: Subplot[], history: Bar[], forecastBars: Bar[], visible: boolean) {
  if (!forecastStudies.length) return;
  const lastHistoryTime = history.at(-1)?.t ?? -Infinity;
  const futureBars = visible && forecastBars.length
    ? forecastBars.filter(bar => bar.t > lastHistoryTime)
    : [];
  if (!history.length || !futureBars.length) {
    for (const item of forecastStudies) item.series.setData([]);
    return;
  }
  const combined = [...history, ...futureBars];
  const startIndex = history.length - 1;
  const results = new Map<Study, ReturnType<typeof calculateIndicator>>();
  for (const { study, series, line } of forecastStudies) {
    if (!results.has(study)) results.set(study, calculateIndicator(combined, study));
    const values = results.get(study)?.[line] ?? [];
    const points: Array<{ time: Time; value: number }> = [];
    for (let i = startIndex; i < combined.length; i++) {
      const value = values[i];
      if (value != null) points.push({ time: utc(combined[i].t), value });
    }
    series.setData(points);
  }
}

export interface IndicatorInput {
  displayed: Bar[];
  projected: Bar[];
  showProjection: boolean;
}

export function createIndicatorsController(chart: IChartApi, host: HTMLElement, publish: (next: PanePosition[]) => void) {
  let studies: Subplot[] = [], forecastStudies: Subplot[] = [];
  let stopMeasuring: (() => void) | undefined;
  let positions: PanePosition[] = [];

  function removeSeries() {
    for (const item of [...studies, ...forecastStudies]) chart.removeSeries(item.series);
    studies = [];
    forecastStudies = [];
  }

  function configure(indicators: Study[], showForecastStudies: boolean) {
    stopMeasuring?.();
    removeSeries();
    const assigned = assignIndicatorPanes(indicators);
    for (const { study, index: i, pane } of assigned) {
      const color = cssColor(studyToken(i));
      const visible = !study.hidden;
      const definition = registry[study.kind];
      if (!definition) continue;
      if (definition.series === "histogram") {
        const series = chart.addSeries(HistogramSeries, { color, visible, priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, pane);
        studies.push({ study, series, line: 0 });
      } else {
        const multiLine = isMultiLineIndicator(study.kind);
        const lines = multiLine ? study.params.length : definition.lineStyles?.length ?? 1;
        for (let line = 0; line < lines; line++) {
          const lineVisible = visible && !(multiLine && study.hiddenLines?.[line]);
          const lineColor = multiLine ? (study.colors?.[line] || cssColor(studyToken(i + line))) : color;
          const lineWidth = multiLine ? (study.widths?.[line] ?? 1) : 1;
          const baseStyle = definition.lineStyles?.[line] ?? LineStyle.Solid;
          const series = chart.addSeries(LineSeries, {
            color: lineColor,
            visible: lineVisible,
            lineWidth,
            lineStyle: baseStyle,
            crosshairMarkerVisible: false, priceLineVisible: false, lastValueVisible: false
          }, pane);
          studies.push({ study, series, line });
          const forecastSeries = chart.addSeries(LineSeries, {
            color: withAlpha(lineColor, "b3"),
            visible: lineVisible && showForecastStudies,
            lineWidth,
            lineStyle: baseStyle === LineStyle.Dashed ? LineStyle.Dotted : LineStyle.Dashed,
            crosshairMarkerVisible: false, priceLineVisible: false, lastValueVisible: false
          }, pane);
          forecastStudies.push({ study, series: forecastSeries, line });
        }
      }
    }
    for (const [i, pane] of chart.panes().entries()) pane.setStretchFactor(i === 0 ? 5 : 1);
    const measurePanes = () => {
      const hostRect = host.getBoundingClientRect();
      const chartPanes = chart.panes();
      const next: Array<{ pane: number; top: number }> = [];
      for (let p = 1; p < chartPanes.length; p++) {
        const el = chartPanes[p].getHTMLElement();
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0) next.push({ pane: p, top: Math.round(rect.top - hostRect.top) });
      }

      if (positions.length === next.length && positions.every((item, idx) => item.pane === next[idx].pane && item.top === next[idx].top)) return;
      positions = next;
      publish(next);
    };
    const observer = new ResizeObserver(measurePanes);
    observer.observe(host);
    for (const chartPane of chart.panes()) {
      const el = chartPane.getHTMLElement();
      if (el) observer.observe(el);
    }
    const frame = requestAnimationFrame(measurePanes);
    stopMeasuring = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }

  function setHistory(bars: Bar[]) {
    const up = cssColor("--up"), down = cssColor("--down");
    const results = new Map<Study, ReturnType<typeof calculateIndicator>>();
    for (const { study, series, line } of studies) {
      if (!results.has(study)) results.set(study, calculateIndicator(bars, study));
      const values = results.get(study)?.[line] ?? [];
      series.setData(bars.map((bar, index) => {
        const time = utc(bar.t), value = values[index];
        if (value == null) return { time };
        return { time, value, color: registry[study.kind]?.pointColor?.(bar, up, down) };
      }));
    }
  }

  function updateForming(bar: Bar, displayed: Bar[]) {
    const up = cssColor("--up"), down = cssColor("--down");
    const results = new Map<Study, ReturnType<typeof calculateIndicator>>();
    for (const { study, series, line } of studies) {
      const definition = registry[study.kind];
      if (!definition?.latest && !results.has(study)) results.set(study, calculateIndicator(displayed, study));
      const value = definition?.latest ? definition.latest(bar) : results.get(study)?.[line]?.at(-1);
      if (value != null) series.update({ time: utc(bar.t), value, color: definition?.pointColor?.(bar, up, down) });
    }
  }

  function project(input: IndicatorInput) {
    const show = input.showProjection;
    for (const { study, series, line } of forecastStudies) {
      const multiLine = isMultiLineIndicator(study.kind);
      series.applyOptions({ visible: show && !study.hidden && !(multiLine && study.hiddenLines?.[line]) });
    }
    syncForecastStudies(forecastStudies, input.displayed, input.projected, show);
  }

  return {
    configure, setHistory, updateForming, project,
    dispose() {
      stopMeasuring?.();
      removeSeries();
    }
  };
}
