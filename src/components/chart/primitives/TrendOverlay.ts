import { Study, Anchor, Drawing } from "@/model";
import { Bar } from "@shared/types";
import { IChartApi, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, Logical, Time } from "lightweight-charts";

export type CandleSeries = ISeriesApi<"Candlestick">;
export type Subplot = { series: ISeriesApi<"Line"> | ISeriesApi<"Histogram">; study: Study; line: number };
export type Draft = { start: Anchor; end?: Anchor };
export type Pixel = { x: number; y: number };
export type DrawingPart = "body" | "start" | "end";
export type DrawingHit = { drawing: Drawing; part: DrawingPart };

export function timeAt(bars: Bar[], logical: number, step: number) {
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

function projectIndex(chart: IChartApi, index: number) {
  const scale = chart.timeScale();
  const before = Math.floor(index);
  const x = scale.logicalToCoordinate(before as Logical);
  const next = scale.logicalToCoordinate((before + 1) as Logical);
  return x === null || next === null ? null : x + (next - x) * (index - before);
}


export class TrendOverlay implements ISeriesPrimitive<Time> {
  bars: Bar[] = [];
  drawings: Drawing[] = [];
  selected?: Drawing;
  preview?: Drawing;
  draft?: Draft;
  step = 60000;
  requestUpdate?: () => void;
  onDraw?: () => void;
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
            context.strokeStyle = color;
            context.fillStyle = color;
            context.lineWidth = selected ? 2 : 1;
            line(a, b);
            if (selected) { dot(a, 4); dot(b, 4); }
          } else if (selected) {
            const y = this.series.priceToCoordinate(drawing.price);
            if (y === null) continue;
            const lineColor = drawing.color || color;
            context.strokeStyle = lineColor;
            context.fillStyle = lineColor;
            context.lineWidth = Math.max(drawing.width ?? 1, 2);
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
        this.onDraw?.();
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