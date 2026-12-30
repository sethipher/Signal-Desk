import { useEffect, useRef, useState } from "react";
import { Settings, X } from "lucide-react";
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle,
  createChart, createSeriesMarkers
} from "lightweight-charts";
import type {
  IChartApi, IPriceLine, ISeriesMarkersPluginApi,
  Logical, MouseEventParams, SeriesMarker, Time
} from "lightweight-charts";
import engine from "@/lib/engine.js";
import { isIndicatorLegendDisabled, isMultiLineIndicator, isSubPaneIndicator } from "../../config/indicators.js";
import { cssColor, formatPrice, studyToken } from "../../model.js";
import type { Anchor, Drawing, Interval, StrategyResult, Study, Tool } from "../../model.js";
import type { Bar } from "@shared/types";
import type { ForecastState } from "../ForecastToolbar.js";
import { IndicatorRow } from "../IndicatorRow.js";
import { ChartHeader } from "./ChartHeader.js";
import { ForecastOverlay, utc } from "./primitives/ForcastOverlay.js";
import { CandleSeries, TrendOverlay, Subplot, Pixel, timeAt, DrawingHit } from "./primitives/TrendOverlay.js";


const candle = (bar: Bar) => ({ time: utc(bar.t), open: bar.o, high: bar.h, low: bar.l, close: bar.c });
const axisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
const secondAxisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" });


interface ChartProps {
  symbol: string; 
  interval: Interval; 
  dataset: string; 
  bars: Bar[]; 
  forming: Bar | null; 
  historyReady: boolean;
  indicators: Study[]; 
  tests: StrategyResult[]; 
  reset: number; 
  tool: Tool; 
  start?: Anchor;
  active: boolean; 
  drawings: Drawing[]; 
  onPoint: (anchor: Anchor) => void; 
  onCursorAnchor?: (anchor: Anchor | null) => void;
  onDrawingChange: (drawing: Drawing, replacement?: Drawing) => void;
  onOpenDrawingSettings?: (drawing: Drawing) => void;
  loadOlder?: () => void; 
  historyStatus?: string; 
  historyError?: boolean;
  live: boolean;
  mode: string;
  feedback?: string;
  onToggleIndicator: (indicatorIndex: number) => void;
  onRemoveIndicator: (indicatorIndex: number) => void;
  onOpenIndicatorSettings: (indicatorIndex: number) => void;
  forecast?: ForecastState;
  forecastBarsSince?: number;
  forecastVisible?: boolean;
  forecastDisabledReason?: string;
  showForecastOverlay?: boolean;
  showForecastIndicators?: boolean;
  onRunForecast: () => void;
  onClearForecast: () => void;
  onToggleForecastVisible: () => void;
  onOpenForecastSettings: () => void;
}
interface ChartInstance {
  chart: IChartApi; 
  candles: CandleSeries; 
  markerLayer: ISeriesMarkersPluginApi<Time>; 
  trends: TrendOverlay;
  forecast: CandleSeries;
  forecastOverlay: ForecastOverlay;
  forecastBars: Bar[];
  forecastVisible: boolean;
  studies: Subplot[];
  forecastStudies: Subplot[];
  sourceBars: Bar[]; 
  displayed: Bar[]; 
  dataset: string; 
  levels: Map<Drawing, IPriceLine>; 
  rangeReady: boolean;
  restoreRange?: { from: number; to: number };
  select: (drawing?: Drawing) => void;
  cancelDrag: () => void;
}

function withAlpha(color: string, alphaHex: string) {
  const hex = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) return hex + alphaHex;
  if (/^#[0-9a-f]{8}$/i.test(hex)) return hex.slice(0, 7) + alphaHex;
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}${alphaHex}`;
  }
  return color;
}

function syncForecastStudies(state: ChartInstance, history: Bar[], forecastBars: Bar[], visible: boolean) {
  if (!state.forecastStudies.length) return;
  const lastHistoryTime = history.at(-1)?.t ?? -Infinity;
  const futureBars = visible && forecastBars.length
    ? forecastBars.filter(bar => bar.t > lastHistoryTime)
    : [];
  if (!history.length || !futureBars.length) {
    for (const item of state.forecastStudies) item.series.setData([]);
    return;
  }
  const combined = [...history, ...futureBars];
  const startIndex = history.length - 1;
  const results = new Map<Study, ReturnType<typeof engine.series>>();
  for (const { study, series, line } of state.forecastStudies) {
    if (!results.has(study)) results.set(study, engine.series(combined, study));
    const values = results.get(study)?.[line] ?? [];
    const points: Array<{ time: Time; value: number }> = [];
    for (let i = startIndex; i < combined.length; i++) {
      const value = values[i];
      if (value != null) points.push({ time: utc(combined[i].t), value });
    }
    series.setData(points);
  }
}

function assignIndicatorPanes(indicators: Study[]) {
  const panes = new Map<string, number>();
  return indicators.map((study, index) => {
    let pane = 0;
    if (isSubPaneIndicator(study.kind)) {
      if (!panes.has(study.kind)) panes.set(study.kind, panes.size + 1);
      pane = panes.get(study.kind)!;
    }
    return { study, index, pane };
  });
}

function scrollToLatest(chart: IChartApi, count: number) {
  if (!count) return;
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, count - 78), to: count + 7 });
}

export function Chart(props: ChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const instance = useRef<ChartInstance | null>(null);
  const latest = useRef(props);
  const [selected, setSelected] = useState<Drawing>();
  const [hover, setHover] = useState<Bar | null>(null);
  const [panePositions, setPanePositions] = useState<Array<{ pane: number; top: number }>>([]);
  const paneObserver = useRef<ResizeObserver | null>(null);
  latest.current = props;
  const forecastResult = props.forecast?.status === "ready" ? props.forecast.result : undefined;
  const forecastVisible = props.forecastVisible !== false;

  useEffect(() => {
    setHover(null);
    latest.current.onCursorAnchor?.(null);
  }, [props.dataset, props.reset]);

  // Initialize the chart and event handlers once; tear them down on unmount.
  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const up = cssColor("--up"), down = cssColor("--down"), grid = cssColor("--grid"), rule = cssColor("--rule");
    const forecastUp = cssColor("--study-1"), forecastDown = cssColor("--study-5"), forecastAccent = cssColor("--study-2");
    
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssColor("--chart") },
        textColor: cssColor("--muted-foreground"), attributionLogo: false,
        panes: { separatorColor: rule, separatorHoverColor: grid }
      },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: rule, minimumWidth: 70 },
      timeScale: { borderColor: rule, timeVisible: true, secondsVisible: false, rightOffset: 8, fixLeftEdge: true },
      localization: { priceFormatter: formatPrice, timeFormatter: (time: Time) => typeof time === "number"
        ? (latest.current.interval === "1s" ? secondAxisTime : axisTime).format(time * 1000) + " UTC" : String(time) }
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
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
    const markerLayer = createSeriesMarkers(candles, []);
    const trends = new TrendOverlay(chart, candles, cssColor("--primary"));
    candles.attachPrimitive(trends);
    const scale = chart.timeScale();
    const updateToolbar = () => {
      const el = toolbar.current;
      if (!el) return;
      const active = trends.preview ?? trends.selected;
      if (!active || !latest.current.active || latest.current.tool !== "pan" || !state.displayed.length) {
        if (el.dataset.pos !== "hidden") {
          el.style.visibility = "hidden";
          el.style.pointerEvents = "none";
          el.dataset.pos = "hidden";
        }
        return;
      }
      const { width, height } = chart.paneSize(0);
      let anchorPoint: Pixel | undefined;
      if (active.kind === "level") {
        const y = candles.priceToCoordinate(active.price);
        if (y !== null) anchorPoint = { x: width / 2, y };
      } else {
        const a = trends.coordinates(active.start);
        const b = trends.coordinates(active.end);
        if (a && b) anchorPoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
      if (!anchorPoint || anchorPoint.y < -4 || anchorPoint.y > height + 4) {
        if (el.dataset.pos !== "hidden") {
          el.style.visibility = "hidden";
          el.style.pointerEvents = "none";
          el.dataset.pos = "hidden";
        }
        return;
      }
      const half = 30;
      const x = Math.round(Math.max(8 + half, Math.min(width - 8 - half, anchorPoint.x)));
      const below = anchorPoint.y + 12;
      const y = Math.round(below + 30 > height - 4 ? Math.max(4, anchorPoint.y - 40) : below);
      const pos = `${x},${y}`;
      if (el.dataset.pos !== pos) {
        el.style.transform = `translate3d(${x}px, ${y}px, 0) translateX(-50%)`;
        el.style.visibility = "visible";
        el.style.pointerEvents = "auto";
        el.dataset.pos = pos;
      }
    };
    trends.onDraw = updateToolbar;
    const select = (drawing?: Drawing) => {
      trends.selected = drawing;
      setSelected(drawing);
      trends.requestUpdate?.();
      updateToolbar();
    };
    const insidePane = (x: number, y: number) => {
      const { width, height } = chart.paneSize(0);
      return x >= 0 && y >= 0 && x < width && y < height;
    };
    const point = (x: number, y: number): Anchor | undefined => {
      const data = state.displayed;
      if (!data.length) return;
      const price = candles.coordinateToPrice(y);
      const origin = scale.logicalToCoordinate(0 as Logical), next = scale.logicalToCoordinate(1 as Logical);
      if (price === null || origin === null || next === null || next === origin) return;
      const logical = (x - origin) / (next - origin);
      return { t: timeAt(data, logical, trends.step), price };
    };
    const crosshair = (event: MouseEventParams<Time>) => {
      const bar = event.seriesData.get(candles);
      const data = instance.current?.displayed;
      const i = event.logical;
      const hovered = bar && i !== undefined && data ? data[i] ?? null : null;
      if (hovered) {
        setHover(hovered);
      } else {
        const forecastBar = instance.current?.forecastVisible && event.seriesData.get(forecast) && event.time !== undefined
          ? instance.current?.forecastBars.find(item => utc(item.t) === event.time) ?? null
          : null;
        setHover(forecastBar);
      }
      if (latest.current.start) {
        const end = event.point && event.paneIndex === 0 ? point(event.point.x, event.point.y) : undefined;
        trends.draft = { start: latest.current.start, end };
        trends.requestUpdate?.();
      }
    };
    let pointer: (Pixel & { id: number; hit?: DrawingHit }) | undefined;
    const cancelDrag = () => {
      const previous = pointer;
      pointer = undefined;
      if (previous && host.hasPointerCapture(previous.id)) host.releasePointerCapture(previous.id);
      const drawing = previous?.hit?.drawing;
      if (drawing?.kind === "level") state.levels.get(drawing)?.applyOptions({ price: drawing.price });
      trends.preview = undefined;
      host.classList.remove("dragging");
      trends.requestUpdate?.();
    };
    const state: ChartInstance = {
      chart, candles, forecast, forecastOverlay, forecastBars: [], forecastVisible: true, markerLayer, trends, studies: [], forecastStudies: [], sourceBars: [], displayed: [], dataset: "",
      levels: new Map(), rangeReady: false, select, cancelDrag
    };
    instance.current = state;
    const panePoint = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const pointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      const { x, y } = panePoint(event);
      if (!insidePane(x, y)) return;
      if (latest.current.tool !== "pan") {
        pointer = { id: event.pointerId, x, y };
        return;
      }
      const hit = trends.hit(x, y);
      select(hit?.drawing);
      if (!hit) return;
      event.preventDefault();
      host.focus({ preventScroll: true });
      host.setPointerCapture(event.pointerId);
      host.classList.add("dragging");
      pointer = { id: event.pointerId, x, y, hit };
    };
    const pointerMove = (event: PointerEvent) => {
      const { x, y } = panePoint(event);
      const inPane = insidePane(x, y);
      latest.current.onCursorAnchor?.(inPane ? point(x, y) ?? null : null);
      const hit = pointer?.id === event.pointerId ? pointer.hit : undefined;
      if (!hit || !pointer) {
        host.classList.toggle("drawing-hover", latest.current.tool === "pan" && inPane && !!trends.hit(x, y));
        return;
      }
      const dx = x - pointer.x, dy = y - pointer.y;
      if (!trends.preview && Math.hypot(dx, dy) < 3) return;
      const { drawing, part } = hit;
      if (drawing.kind === "level") {
        const origin = candles.priceToCoordinate(drawing.price);
        const price = origin === null ? null : candles.coordinateToPrice(origin + dy);
        if (price === null) return;
        trends.preview = { ...drawing, price };
        state.levels.get(drawing)?.applyOptions({ price });
      } else {
        const move = (anchor: Anchor) => {
          const origin = trends.coordinates(anchor);
          return origin && point(origin.x + dx, origin.y + dy);
        };
        const start = part === "end" ? drawing.start : move(drawing.start);
        const end = part === "start" ? drawing.end : move(drawing.end);
        if (!start || !end) return;
        trends.preview = { kind: "trend", start, end };
      }
      trends.requestUpdate?.();
    };
    const pointerUp = (event: PointerEvent) => {
      if (pointer?.id !== event.pointerId) return;
      const { hit, x, y } = pointer;
      if (hit) {
        pointerMove(event);
        const replacement = trends.preview;
        cancelDrag();
        if (replacement && latest.current.drawings.includes(hit.drawing)) {
          latest.current.onDrawingChange(hit.drawing, replacement);
          select(replacement);
        }
        return;
      }
      pointer = undefined;
      const end = panePoint(event);
      if (latest.current.tool === "pan" || !insidePane(end.x, end.y) || Math.hypot(end.x - x, end.y - y) > 7) return;
      const anchor = point(end.x, end.y);
      if (anchor) latest.current.onPoint(anchor);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelDrag();
        select();
      } else if ((event.key === "Delete" || event.key === "Backspace") && trends.selected) {
        event.preventDefault();
        const drawing = trends.selected;
        cancelDrag();
        select();
        latest.current.onDrawingChange(drawing);
      }
    };
    const clearHover = () => {
      host.classList.remove("drawing-hover");
      latest.current.onCursorAnchor?.(null);
    };
    const checkHistory = (range: ReturnType<typeof scale.getVisibleLogicalRange>) => {
      const current = latest.current;
      if (state.rangeReady && state.dataset === current.dataset && range && range.from < 90 && !current.historyError) current.loadOlder?.();
    };
    host.addEventListener("pointerdown", pointerDown, true);
    host.addEventListener("pointermove", pointerMove);
    host.addEventListener("pointerup", pointerUp);
    host.addEventListener("pointercancel", cancelDrag);
    host.addEventListener("lostpointercapture", cancelDrag);
    host.addEventListener("pointerleave", clearHover);
    host.addEventListener("keydown", keyDown);
    scale.subscribeVisibleLogicalRangeChange(checkHistory);
    chart.subscribeCrosshairMove(crosshair);
    return () => {
      host.removeEventListener("pointerdown", pointerDown, true);
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerup", pointerUp);
      host.removeEventListener("pointercancel", cancelDrag);
      host.removeEventListener("lostpointercapture", cancelDrag);
      host.removeEventListener("pointerleave", clearHover);
      host.removeEventListener("keydown", keyDown);
      cancelDrag();
      scale.unsubscribeVisibleLogicalRangeChange(checkHistory);
      chart.unsubscribeCrosshairMove(crosshair);
      latest.current.onCursorAnchor?.(null);
      paneObserver.current?.disconnect();
      paneObserver.current = null;
      instance.current = null;
      chart.remove();
    };
  }, []);

  // Sync candle data and preserve the visible range across data and dataset changes.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const isNew = state.dataset !== props.dataset;
    if (isNew) {
      state.rangeReady = false;
      state.restoreRange = undefined;
      state.cancelDrag();
      state.select();
    }
    const scale = state.chart.timeScale();
    const range = scale.getVisibleLogicalRange();
    const oldBars = state.displayed;
    if (isNew || state.sourceBars !== props.bars) {
      state.dataset = props.dataset;
      state.sourceBars = props.bars;
      const forming = latest.current.forming;
      state.displayed = forming && forming.t > (props.bars.at(-1)?.t ?? 0) ? [...props.bars, forming] : props.bars;
      state.candles.setData(state.displayed.map(candle));
      if (state.rangeReady && range) {
        const shift = state.displayed.findIndex(bar => bar.t === oldBars[0]?.t);
        const following = range.to >= oldBars.length - 1;
        const delta = following ? state.displayed.length - oldBars.length : Math.max(0, shift);
        state.restoreRange = { from: range.from + delta, to: range.to + delta };
      }
    }
  }, [props.bars, props.dataset, props.historyReady, props.interval]);

  // Update the forecast series and overlay, keeping it visible until cleared, re-run, or dataset changes.
  useEffect(() => {
    const state = instance.current;
    if (!state || (!forecastResult && !state.forecastBars.length)) return;
    const scale = state.chart.timeScale();
    const range = scale.getVisibleLogicalRange();
    if (forecastResult) {
      const visible = forecastVisible;
      state.forecastBars = forecastResult.bars;
      state.forecastVisible = visible;
      state.forecast.applyOptions({ visible });
      state.forecastOverlay.bars = visible && props.showForecastOverlay !== false ? forecastResult.bars : [];
      state.forecast.setData(forecastResult.bars.map(candle));
      state.forecastOverlay.requestUpdate?.();
      // Keep the view where it is when panned back. Reveal the remaining projection at the live edge.
      if (visible && range && range.to >= state.displayed.length - 1) {
        const lastDisplayedTime = state.displayed.at(-1)?.t ?? 0;
        const futureCount = forecastResult.bars.filter(bar => bar.t > lastDisplayedTime).length;
        if (futureCount > 0) {
          scale.setVisibleLogicalRange({ from: range.from, to: Math.max(range.to, state.displayed.length + futureCount) });
          return;
        }
      }
    } else {
      state.forecastBars = [];
      state.forecastOverlay.bars = [];
      state.forecast.setData([]);
      state.forecastOverlay.requestUpdate?.();
    }
    if (range) scale.setVisibleLogicalRange(range);
  }, [forecastResult]);

  // Toggle forecast visibility and overlay rendering.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    state.forecastVisible = forecastVisible;
    state.forecast.applyOptions({ visible: forecastVisible });
    state.forecastOverlay.bars = forecastResult && forecastVisible && props.showForecastOverlay !== false ? forecastResult.bars : [];
    state.forecastOverlay.requestUpdate?.();
  }, [forecastResult, forecastVisible, props.showForecastOverlay]);

  // Rebuild indicator series and panes after the indicator configuration changes.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    for (const item of state.studies) state.chart.removeSeries(item.series);
    for (const item of state.forecastStudies) state.chart.removeSeries(item.series);
    state.studies = [];
    state.forecastStudies = [];
    const assigned = assignIndicatorPanes(props.indicators);
    const showForecastStudies = forecastVisible && props.showForecastIndicators !== false;
    for (const { study, index: i, pane } of assigned) {
      const color = cssColor(studyToken(i));
      const visible = !study.hidden;
      if (study.kind === "volume") {
        const series = state.chart.addSeries(HistogramSeries, { color, visible, priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, pane);
        state.studies.push({ study, series, line: 0 });
      } else {
        const multiLine = isMultiLineIndicator(study.kind);
        const lines = study.kind === "boll" ? 3
          : study.kind === "macd" ? 2
          : multiLine ? study.params.length
          : 1;
        for (let line = 0; line < lines; line++) {
          const lineVisible = visible && !(multiLine && study.hiddenLines?.[line]);
          const lineColor = multiLine ? (study.colors?.[line] || cssColor(studyToken(i + line))) : color;
          const lineWidth = multiLine ? (study.widths?.[line] ?? 1) : 1;
          const baseStyle = multiLine ? LineStyle.Solid : line === 1 ? LineStyle.Dashed : LineStyle.Solid;
          const series = state.chart.addSeries(LineSeries, {
            color: lineColor,
            visible: lineVisible,
            lineWidth,
            lineStyle: baseStyle,
            crosshairMarkerVisible: false, priceLineVisible: false, lastValueVisible: false
          }, pane);
          state.studies.push({ study, series, line });
          const forecastSeries = state.chart.addSeries(LineSeries, {
            color: withAlpha(lineColor, "b3"),
            visible: lineVisible && showForecastStudies,
            lineWidth,
            lineStyle: baseStyle === LineStyle.Dashed ? LineStyle.Dotted : LineStyle.Dashed,
            crosshairMarkerVisible: false, priceLineVisible: false, lastValueVisible: false
          }, pane);
          state.forecastStudies.push({ study, series: forecastSeries, line });
        }
      }
    }
    for (const [i, pane] of state.chart.panes().entries()) pane.setStretchFactor(i === 0 ? 5 : 1);

    const measurePanes = () => {
      const current = instance.current;
      const host = container.current;
      if (!current || !host) return;
      const hostRect = host.getBoundingClientRect();
      const chartPanes = current.chart.panes();
      const next: Array<{ pane: number; top: number }> = [];
      for (let p = 1; p < chartPanes.length; p++) {
        const el = chartPanes[p].getHTMLElement();
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0) next.push({ pane: p, top: Math.round(rect.top - hostRect.top) });
      }
      setPanePositions(previous =>
        previous.length === next.length && previous.every((item, idx) => item.pane === next[idx].pane && item.top === next[idx].top)
          ? previous
          : next
      );
    };

    paneObserver.current?.disconnect();
    const observer = new ResizeObserver(measurePanes);
    if (container.current) observer.observe(container.current);
    for (const chartPane of state.chart.panes()) {
      const el = chartPane.getHTMLElement();
      if (el) observer.observe(el);
    }
    paneObserver.current = observer;
    const frame = requestAnimationFrame(measurePanes);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (paneObserver.current === observer) paneObserver.current = null;
    };
  }, [props.indicators]);

  // Calculate and set indicator data for the current bars.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const up = cssColor("--up"), down = cssColor("--down");
    const results = new Map<Study, ReturnType<typeof engine.series>>();
    for (const { study, series, line } of state.studies) {
      if (!results.has(study)) results.set(study, engine.series(props.bars, study));
      const values = results.get(study)?.[line] ?? [];
      series.setData(props.bars.map((bar, index) => {
        const time = utc(bar.t), value = values[index];
        if (value == null) return { time };
        return study.kind === "volume" ? { time, value, color: bar.c >= bar.o ? up + "80" : down + "80" } : { time, value };
      }));
    }
  }, [props.indicators, props.bars]);

  // Project active line indicators across the remaining forecast horizon.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const show = forecastVisible && props.showForecastIndicators !== false;
    for (const { study, series, line } of state.forecastStudies) {
      const multiLine = isMultiLineIndicator(study.kind);
      series.applyOptions({ visible: show && !study.hidden && !(multiLine && study.hiddenLines?.[line]) });
    }
    syncForecastStudies(
      state,
      state.displayed.length ? state.displayed : props.bars,
      forecastResult?.bars ?? [],
      show
    );
  }, [props.indicators, props.bars, forecastResult, forecastVisible, props.showForecastIndicators]);

  // Update the live candle and indicator data as the in-progress bar changes.
  useEffect(() => {
    const state = instance.current;
    const bar = props.forming;
    if (!state || !bar || bar.t <= (props.bars.at(-1)?.t ?? 0) || bar.t < (state.displayed.at(-1)?.t ?? 0)) return;
    if (state.displayed === props.bars) state.displayed = [...props.bars];
    if (state.displayed.at(-1)?.t === bar.t) state.displayed[state.displayed.length - 1] = bar;
    else state.displayed.push(bar);
    state.candles.update(candle(bar));
    state.trends.bars = state.displayed;
    const up = cssColor("--up"), down = cssColor("--down");
    const results = new Map<Study, ReturnType<typeof engine.series>>();
    for (const { study, series, line } of state.studies) {
      if (study.kind === "volume") {
        series.update({ time: utc(bar.t), value: bar.v, color: (bar.c >= bar.o ? up : down) + "80" });
        continue;
      }
      if (!results.has(study)) results.set(study, engine.series(state.displayed, study));
      const value = results.get(study)?.[line]?.at(-1);
      if (value != null) series.update({ time: utc(bar.t), value });
    }
    syncForecastStudies(
      state,
      state.displayed,
      state.forecastBars,
      state.forecastVisible && props.showForecastIndicators !== false
    );
  }, [props.forming, props.bars, props.indicators, props.showForecastIndicators]);

  // Initialize or restore the visible range and refresh trend overlay geometry.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const scale = state.chart.timeScale();
    if (!state.rangeReady && props.historyReady && state.displayed.length) {
      scrollToLatest(state.chart, state.displayed.length);
      state.rangeReady = true;
    } else if (state.restoreRange) {
      scale.setVisibleLogicalRange(state.restoreRange);
      state.restoreRange = undefined;
    }
    state.trends.bars = state.displayed;
    state.trends.step = engine.intervals[props.interval] * 1000;
    state.trends.requestUpdate?.();
  }, [props.bars, props.dataset, props.historyReady, props.interval]);

  // Configure time-axis labels for the selected interval.
  useEffect(() => {
    instance.current?.chart.timeScale().applyOptions({ timeVisible: props.interval !== "1D", secondsVisible: props.interval === "1s" });
  }, [props.interval]);

  // Add backtest entry and exit markers to the candle series.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const markers: SeriesMarker<Time>[] = [];
    props.tests.forEach((result, i) => {
      const color = cssColor(studyToken(i + 2));
      for (const mark of result.marks) {
        const bar = props.bars[mark.i];
        if (bar) markers.push({ time: utc(bar.t), position: mark.side > 0 ? "belowBar" : "aboveBar", color, shape: mark.side > 0 ? "arrowUp" : "arrowDown" });
      }
    });
    state.markerLayer.setMarkers(markers.sort((a, b) => Number(a.time) - Number(b.time)));
  }, [props.bars, props.tests]);

  // Sync price-level and trend drawings with the chart.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    for (const [drawing, line] of state.levels) {
      if (props.drawings.includes(drawing)) continue;
      state.candles.removePriceLine(line);
      state.levels.delete(drawing);
    }
    for (const drawing of props.drawings) {
      if (drawing.kind !== "level" || state.levels.has(drawing)) continue;
      state.levels.set(drawing, state.candles.createPriceLine({
        price: drawing.price, color: drawing.color || cssColor("--primary"), lineWidth: drawing.width ?? 1, lineStyle: LineStyle.Solid, axisLabelVisible: true
      }));
    }
    if (state.trends.selected && !props.drawings.includes(state.trends.selected)) {
      state.cancelDrag();
      state.select();
    }
    state.trends.drawings = props.drawings;
    state.trends.requestUpdate?.();
  }, [props.drawings]);

  // Scroll to the latest bar when the reset signal changes.
  useEffect(() => {
    const state = instance.current;
    if (state) scrollToLatest(state.chart, state.displayed.length);
  }, [props.reset]);

  // Update the draft trend and switch scroll behavior for pan mode.
  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    state.trends.draft = props.start ? { start: props.start } : undefined;
    state.trends.requestUpdate?.();
    state.chart.applyOptions({ handleScroll: { pressedMouseMove: props.tool === "pan", horzTouchDrag: props.tool === "pan" } });
  }, [props.start, props.tool]);

  // Cancel active drawing interactions outside pan mode.
  useEffect(() => {
    if (props.active && props.tool === "pan") return;
    instance.current?.cancelDrag();
    instance.current?.select();
  }, [props.active, props.tool]);

  // Reposition the floating toolbar after selection or mode updates mount it.
  useEffect(() => {
    instance.current?.trends.requestUpdate?.();
  }, [selected, props.active, props.tool]);

  const latestBar = props.forming ?? props.bars.at(-1);
  const bar = hover ?? latestBar;
  const barTag = !bar
    ? ""
    : props.forming?.t === bar.t
      ? " (forming)"
      : forecastResult && forecastVisible && forecastResult.bars.includes(bar)
        ? " (forecast)"
        : "";

  const assignedPanes = assignIndicatorPanes(props.indicators);

  return (
  <div className="relative isolate flex flex-1 min-w-0 min-h-0 overflow-hidden">
    {/* THE CHART */}
    <div 
      className="plot flex-1 min-w-0 min-h-0 overflow-hidden" 
      ref={container} 
      tabIndex={0} 
      aria-label={`Candlestick chart for ${props.symbol}`} 
    />
    <ChartHeader
      symbol={props.symbol}
      interval={props.interval}
      active={props.active}
      latest={latestBar}
      bar={bar}
      barTag={barTag}
      live={props.live}
      mode={props.mode}
      feedback={props.feedback}
      indicators={props.indicators}
      onToggleIndicator={props.onToggleIndicator}
      onRemoveIndicator={props.onRemoveIndicator}
      onOpenIndicatorSettings={props.onOpenIndicatorSettings}
      forecast={props.forecast}
      forecastBarsSince={props.forecastBarsSince}
      forecastVisible={forecastVisible}
      forecastDisabledReason={props.forecastDisabledReason}
      onRunForecast={props.onRunForecast}
      onClearForecast={props.onClearForecast}
      onToggleForecastVisible={props.onToggleForecastVisible}
      onOpenForecastSettings={props.onOpenForecastSettings}
    />
    {panePositions.map(({ pane, top }) => {
      const items = assignedPanes.filter(item => item.pane === pane && !isIndicatorLegendDisabled(item.study.kind));
      if (items.length === 0) return null;
      return (
        <div
          key={`pane-legend-${pane}`}
          className="absolute left-3 right-23 z-10 flex flex-col items-start gap-[2px] pointer-events-none"
          style={{ top: top + 6 }}
          aria-label="Sub-pane indicators"
        >
          {items.map(({ study, index }) => (
            <IndicatorRow
              key={`${study.kind}-${index}`}
              study={study}
              index={index}
              onOpenSettings={props.onOpenIndicatorSettings}
              onToggle={props.onToggleIndicator}
              onRemove={props.onRemoveIndicator}
            />
          ))}
        </div>
      );
    })}
      
      {/* Floating drawing toolbar anchored below the selected drawing */}
      {selected && props.active && props.tool === "pan" && (
        <div
          ref={toolbar}
          role="toolbar"
          aria-label="Drawing actions"
          style={{ visibility: "hidden", pointerEvents: "none" }}
          className="absolute top-0 left-0 z-10 inline-flex items-center gap-[2px] px-[4px] py-[2px] border border-rule rounded-[5px] bg-raised shadow-[0_4px_12px_#0006]"
        >
          {/* Settings button */}
          <button
            type="button"
            data-slot="drawing-action"
            disabled={selected.kind !== "level" || !props.onOpenDrawingSettings}
            aria-label="Drawing settings"
            title={selected.kind === "level" ? "Drawing settings" : "Drawing settings (coming soon)"}
            className={
              selected.kind === "level" && props.onOpenDrawingSettings
                ? "inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground cursor-pointer [transition:color_120ms_ease,background-color_120ms_ease,border-color_120ms_ease] hover:text-ink hover:bg-surface hover:border-rule"
                : "inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground opacity-50 cursor-not-allowed"
            }
            onClick={() => {
              if (selected.kind !== "level" || !props.onOpenDrawingSettings) return;
              props.onOpenDrawingSettings(selected);
            }}
          >
            <Settings size={14} aria-hidden="true" />
          </button>
          {/* delete drawing button */}
          <button
            type="button"
            data-slot="drawing-action"
            aria-label="Delete drawing"
            title="Delete drawing (Delete)"
            className="inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground cursor-pointer [transition:color_120ms_ease,background-color_120ms_ease,border-color_120ms_ease] hover:text-ink hover:bg-surface hover:border-rule"
            onClick={() => {
              instance.current?.cancelDrag();
              props.onDrawingChange(selected);
              instance.current?.select();
              container.current?.focus({ preventScroll: true });
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {props.historyStatus && 
        <div className="history-status" role="status">
          {props.historyStatus} 
          {props.historyError && 
            <button type="button" onClick={props.loadOlder}>
              Retry history
            </button>
          }
        </div>}
  </div>
  );
}
