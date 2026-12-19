import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle,
  createChart, createSeriesMarkers
} from "lightweight-charts";
import type {
  IChartApi, IPriceLine, IPrimitivePaneRenderer, ISeriesApi, ISeriesMarkersPluginApi,
  ISeriesPrimitive, Logical, MouseEventParams, SeriesMarker, Time, UTCTimestamp
} from "lightweight-charts";
import engine from "../engine.js";
import { cssColor, formatPrice, studyToken } from "./model";
import type { Anchor, Drawing, Interval, StrategyResult, Study, Tool } from "./model";
import type { ForecastResult, Bar } from "@shared/types";


type CandleSeries = ISeriesApi<"Candlestick">;
type Subplot = { series: ISeriesApi<"Line"> | ISeriesApi<"Histogram">; study: Study; line: number };
type Draft = { start: Anchor; end?: Anchor };
type Pixel = { x: number; y: number };
type DrawingPart = "body" | "start" | "end";
type DrawingHit = { drawing: Drawing; part: DrawingPart };
const utc = (milliseconds: number) => Math.floor(milliseconds / 1000) as UTCTimestamp;
const candle = (bar: Bar) => ({ time: utc(bar.t), open: bar.o, high: bar.h, low: bar.l, close: bar.c });
const axisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
const secondAxisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" });

function timeAt(bars: Bar[], logical: number, step: number) {
  const last = bars.length - 1;
  if (logical <= 0) return bars[0].t + logical * step;
  if (logical >= last) return bars[last].t + (logical - last) * step;
  const i = Math.floor(logical);
  return bars[i].t + (bars[i + 1].t - bars[i].t) * (logical - i);
}

function indexAt(bars: Bar[], time: number, step: number) {
  const last = bars.length - 1;
  if (time <= bars[0].t) return (time - bars[0].t) / step;
  if (time >= bars[last].t) return last + (time - bars[last].t) / step;
  let before = 0, after = last;
  while (after - before > 1) {
    const mid = Math.floor((before + after) / 2);
    if (bars[mid].t <= time) before = mid;
    else after = mid;
  }
  return before + (time - bars[before].t) / (bars[after].t - bars[before].t);
}

class TrendOverlay implements ISeriesPrimitive<Time> {
  bars: Bar[] = [];
  drawings: Drawing[] = [];
  selected?: Drawing;
  preview?: Drawing;
  draft?: Draft;
  step = 60000;
  requestUpdate?: () => void;
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly views;

  constructor(private chart: IChartApi, private series: CandleSeries, color: string) {
    this.renderer = {
      draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        if (!this.bars.length) return;
        context.save();
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = 1;
        const line = (a: Pixel, b: Pixel) => {
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        };
        const dot = ({ x, y }: Pixel, radius: number) => {
          context.beginPath();
          context.arc(x, y, radius, 0, Math.PI * 2);
          context.fill();
        };
        for (const saved of this.drawings) {
          const selected = saved === this.selected;
          const drawing = selected && this.preview ? this.preview : saved;
          if (drawing.kind === "trend") {
            const a = this.coordinates(drawing.start), b = this.coordinates(drawing.end);
            if (!a || !b) continue;
            context.lineWidth = selected ? 2 : 1;
            line(a, b);
            if (selected) { dot(a, 4); dot(b, 4); }
          } else if (selected) {
            const y = this.series.priceToCoordinate(drawing.price);
            if (y === null) continue;
            context.lineWidth = 2;
            line({ x: 0, y }, { x: mediaSize.width, y });
            dot({ x: mediaSize.width / 2, y }, 4);
          }
        }
        if (this.draft) {
          const start = this.coordinates(this.draft.start);
          const end = this.draft.end && this.coordinates(this.draft.end);
          context.lineWidth = 1;
          if (start && end) {
            context.setLineDash([4, 3]);
            line(start, end);
            context.setLineDash([]);
          }
          if (start) dot(start, 3);
        }
        context.restore();
      })
    };
    this.views = [{ zOrder: () => "top" as const, renderer: () => this.renderer }];
  }
  paneViews() { return this.views; }
  attached({ requestUpdate }: Parameters<NonNullable<ISeriesPrimitive<Time>["attached"]>>[0]) {
    this.requestUpdate = requestUpdate;
  }
  detached() { this.requestUpdate = undefined; }
  coordinates(point: Anchor): Pixel | undefined {
    if (!this.bars.length) return;
    const x = projectIndex(this.chart, indexAt(this.bars, point.t, this.step));
    const y = this.series.priceToCoordinate(point.price);
    if (x !== null && y !== null) return { x, y };
  }

  hit(x: number, y: number): DrawingHit | undefined {
    const selected = this.selected;
    if (selected?.kind === "trend") {
      for (const part of ["start", "end"] as const) {
        const endpoint = this.coordinates(selected[part]);
        if (endpoint && Math.hypot(x - endpoint.x, y - endpoint.y) <= 8) return { drawing: selected, part };
      }
    }
    let best: Drawing | undefined;
    let distance = 7;
    for (const drawing of this.drawings) {
      let gap: number;
      if (drawing.kind === "level") {
        const level = this.series.priceToCoordinate(drawing.price);
        if (level === null) continue;
        gap = Math.abs(y - level);
      } else {
        const a = this.coordinates(drawing.start), b = this.coordinates(drawing.end);
        if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const fraction = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        gap = Math.hypot(x - a.x - fraction * dx, y - a.y - fraction * dy);
      }
      if (gap <= distance) { best = drawing; distance = gap; }
    }
    if (best) return { drawing: best, part: "body" };
  }
}

function projectIndex(chart: IChartApi, index: number) {
  const scale = chart.timeScale();
  const before = Math.floor(index);
  const x = scale.logicalToCoordinate(before as Logical);
  const next = scale.logicalToCoordinate((before + 1) as Logical);
  return x === null || next === null ? null : x + (next - x) * (index - before);
}

class ForecastOverlay implements ISeriesPrimitive<Time> {
  bars: Bar[] = [];
  requestUpdate?: () => void;
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly views;

  constructor(private chart: IChartApi, private color: string) {
    this.renderer = {
      draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        if (!this.bars.length) return;
        const scale = this.chart.timeScale();
        const x0 = scale.timeToCoordinate(utc(this.bars[0].t));
        const xLast = scale.timeToCoordinate(utc(this.bars[this.bars.length - 1].t));
        if (x0 === null && xLast === null) return;
        const x1 = this.bars.length > 1 ? scale.timeToCoordinate(utc(this.bars[1].t)) : null;
        const halfBar = x0 !== null && x1 !== null ? Math.abs(x1 - x0) / 2 : scale.options().barSpacing / 2;
        const left = x0 !== null ? x0 - halfBar : 0;
        const right = xLast !== null ? xLast + halfBar : mediaSize.width;
        const drawLeft = Math.max(0, left);
        const drawRight = Math.min(mediaSize.width, right);
        if (drawRight <= drawLeft) return;

        context.save();
        context.fillStyle = this.color + "14";
        context.fillRect(drawLeft, 0, drawRight - drawLeft, mediaSize.height);

        context.fillStyle = this.color + "80";
        context.fillRect(drawLeft, 0, drawRight - drawLeft, 2);

        if (left >= 0 && left <= mediaSize.width) {
          const lineX = Math.round(left) + 0.5;
          context.strokeStyle = this.color + "66";
          context.lineWidth = 1;
          context.setLineDash([4, 4]);
          context.beginPath();
          context.moveTo(lineX, 0);
          context.lineTo(lineX, mediaSize.height);
          context.stroke();
          context.setLineDash([]);

          if (drawRight - left >= 56) {
            context.fillStyle = this.color + "cc";
            context.font = '600 10px "Cascadia Mono", Consolas, monospace';
            context.textBaseline = "top";
            context.fillText("FORECAST", left + 6, 8);
          }
        }
        context.restore();
      })
    };
    this.views = [{ zOrder: () => "bottom" as const, renderer: () => this.renderer }];
  }
  paneViews() { return this.views; }
  attached({ requestUpdate }: Parameters<NonNullable<ISeriesPrimitive<Time>["attached"]>>[0]) {
    this.requestUpdate = requestUpdate;
  }
  detached() { this.requestUpdate = undefined; }
}

interface Props {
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
  onHover: (bar: Bar | null) => void;
  onDrawingChange: (drawing: Drawing, replacement?: Drawing) => void;
  loadOlder?: () => void; 
  historyStatus?: string; 
  historyError?: boolean;
  forecast?: ForecastResult;
  forecastVisible?: boolean;
  showForecastOverlay?: boolean;
  legend?: ReactNode;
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
  sourceBars: Bar[]; 
  displayed: Bar[]; 
  dataset: string; 
  levels: Map<Drawing, IPriceLine>; 
  rangeReady: boolean;
  restoreRange?: { from: number; to: number };
  select: (drawing?: Drawing) => void;
  cancelDrag: () => void;
}

function scrollToLatest(chart: IChartApi, count: number) {
  if (!count) return;
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, count - 78), to: count + 7 });
}

export function PriceChart(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<ChartInstance | null>(null);
  const latest = useRef(props);
  const [selected, setSelected] = useState<Drawing>();
  latest.current = props;

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const up = cssColor("--up"), down = cssColor("--down"), grid = cssColor("--grid"), rule = cssColor("--rule");
    const forecastUp = cssColor("--study-1"), forecastDown = cssColor("--study-5"), forecastAccent = cssColor("--study-2");
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssColor("--chart") },
        textColor: cssColor("--muted-foreground"), attributionLogo: true,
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
    const select = (drawing?: Drawing) => {
      trends.selected = drawing;
      setSelected(drawing);
      trends.requestUpdate?.();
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
        latest.current.onHover(hovered);
      } else {
        const forecastBar = instance.current?.forecastVisible && event.seriesData.get(forecast) && event.time !== undefined
          ? instance.current?.forecastBars.find(item => utc(item.t) === event.time) ?? null
          : null;
        latest.current.onHover(forecastBar);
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
      chart, candles, forecast, forecastOverlay, forecastBars: [], forecastVisible: true, markerLayer, trends, studies: [], sourceBars: [], displayed: [], dataset: "",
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
      const hit = pointer?.id === event.pointerId ? pointer.hit : undefined;
      if (!hit || !pointer) {
        host.classList.toggle("drawing-hover", latest.current.tool === "pan" && insidePane(x, y) && !!trends.hit(x, y));
        return;
      }
      const dx = x - pointer.x, dy = y - pointer.y;
      if (!trends.preview && Math.hypot(dx, dy) < 3) return;
      const { drawing, part } = hit;
      if (drawing.kind === "level") {
        const origin = candles.priceToCoordinate(drawing.price);
        const price = origin === null ? null : candles.coordinateToPrice(origin + dy);
        if (price === null) return;
        trends.preview = { kind: "level", price };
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
    const clearHover = () => host.classList.remove("drawing-hover");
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
      instance.current = null;
      chart.remove();
    };
  }, []);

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

  const anchor = props.bars.at(-1);
  useEffect(() => {
    const state = instance.current;
    if (!state || (!props.forecast && !state.forecastBars.length)) return;
    const scale = state.chart.timeScale();
    const range = scale.getVisibleLogicalRange();
    const forecast = props.forecast;
    if (forecast && anchor?.t === forecast.anchorTime) {
      const visible = props.forecastVisible !== false;
      state.forecastBars = forecast.bars;
      state.forecastVisible = visible;
      state.forecast.applyOptions({ visible });
      state.forecastOverlay.bars = visible && props.showForecastOverlay !== false ? forecast.bars : [];
      state.forecast.setData(forecast.bars.map(candle));
      state.forecastOverlay.requestUpdate?.();
      // Keep the view where it is when panned back. Reveal the full projection at the live edge.
      if (visible && range && range.to >= state.displayed.length - 1) {
        scale.setVisibleLogicalRange({ from: range.from, to: Math.max(range.to, props.bars.length + forecast.bars.length) });
        return;
      }
    } else {
      state.forecastBars = [];
      state.forecastOverlay.bars = [];
      state.forecast.setData([]);
      state.forecastOverlay.requestUpdate?.();
    }
    if (range) scale.setVisibleLogicalRange(range);
  }, [props.forecast, anchor?.t]);

  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    const visible = props.forecastVisible !== false;
    const active = props.forecast && anchor?.t === props.forecast.anchorTime;
    state.forecastVisible = visible;
    state.forecast.applyOptions({ visible });
    state.forecastOverlay.bars = active && visible && props.showForecastOverlay !== false ? props.forecast!.bars : [];
    state.forecastOverlay.requestUpdate?.();
  }, [props.forecast, props.forecastVisible, props.showForecastOverlay, anchor?.t]);

  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    for (const item of state.studies) state.chart.removeSeries(item.series);
    state.studies = [];
    const panes = new Map<string, number>();
    for (const [i, study] of props.indicators.entries()) {
      let pane = 0;
      if (["volume", "rsi", "macd"].includes(study.kind)) {
        if (!panes.has(study.kind)) panes.set(study.kind, panes.size + 1);
        pane = panes.get(study.kind)!;
      }
      const color = cssColor(studyToken(i));
      const visible = !study.hidden;
      if (study.kind === "volume") {
        const series = state.chart.addSeries(HistogramSeries, { color, visible, priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, pane);
        state.studies.push({ study, series, line: 0 });
      } else {
        const lines = study.kind === "boll" ? 3 : study.kind === "macd" ? 2 : 1;
        for (let line = 0; line < lines; line++) {
          const series = state.chart.addSeries(LineSeries, {
            color, visible, lineWidth: 1, lineStyle: line === 1 ? LineStyle.Dashed : LineStyle.Solid,
            crosshairMarkerVisible: false, priceLineVisible: false, lastValueVisible: false
          }, pane);
          state.studies.push({ study, series, line });
        }
      }
    }
    for (const [i, pane] of state.chart.panes().entries()) pane.setStretchFactor(i === 0 ? 5 : 1);
  }, [props.indicators]);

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

  useEffect(() => {
    const state = instance.current;
    const bar = props.forming;
    if (!state || !bar || bar.t <= (props.bars.at(-1)?.t ?? 0) || bar.t < (state.displayed.at(-1)?.t ?? 0)) return;
    if (state.displayed === props.bars) state.displayed = [...props.bars];
    if (state.displayed.at(-1)?.t === bar.t) state.displayed[state.displayed.length - 1] = bar;
    else state.displayed.push(bar);
    state.candles.update(candle(bar));
    state.trends.bars = state.displayed;
    for (const { study, series } of state.studies) {
      if (study.kind === "volume") series.update({ time: utc(bar.t), value: bar.v, color: cssColor(bar.c >= bar.o ? "--up" : "--down") + "80" });
    }
  }, [props.forming, props.bars, props.indicators]);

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

  useEffect(() => {
    instance.current?.chart.timeScale().applyOptions({ timeVisible: props.interval !== "1D", secondsVisible: props.interval === "1s" });
  }, [props.interval]);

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
        price: drawing.price, color: cssColor("--primary"), lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: true
      }));
    }
    if (state.trends.selected && !props.drawings.includes(state.trends.selected)) {
      state.cancelDrag();
      state.select();
    }
    state.trends.drawings = props.drawings;
    state.trends.requestUpdate?.();
  }, [props.drawings]);

  useEffect(() => {
    const state = instance.current;
    if (state) scrollToLatest(state.chart, state.displayed.length);
  }, [props.reset]);

  useEffect(() => {
    const state = instance.current;
    if (!state) return;
    state.trends.draft = props.start ? { start: props.start } : undefined;
    state.trends.requestUpdate?.();
    state.chart.applyOptions({ handleScroll: { pressedMouseMove: props.tool === "pan", horzTouchDrag: props.tool === "pan" } });
  }, [props.start, props.tool]);

  useEffect(() => {
    if (props.active && props.tool === "pan") return;
    instance.current?.cancelDrag();
    instance.current?.select();
  }, [props.active, props.tool]);

  return (
  <div className="chart-area">
    <div className="plot lw-chart" ref={container} tabIndex={0} aria-label={`Candlestick chart for ${props.symbol}`} />
      {props.legend && <div className="chart-legend">{props.legend}</div>}
      {selected && props.active && props.tool === "pan" && 
        <button 
          type="button" 
          className="drawing-delete" 
          title="Delete selected drawing (Delete)"
          onClick={() => {
            instance.current?.cancelDrag();
            props.onDrawingChange(selected);
            instance.current?.select();
            container.current?.focus({ preventScroll: true });
          }}
        >
          Delete drawing
        </button>
      }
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
