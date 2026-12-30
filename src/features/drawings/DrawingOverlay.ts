import type { Anchor, Drawing, Tool } from "@/model";
import { drawingTool, drawingTools } from "./registry";
import type { Draft, DrawingPart, Pixel } from "./types";
import type { CandleSeries } from "@/components/chart/chartTypes";
import { Bar } from "@shared/types";
import { IChartApi, IPrimitivePaneRenderer, ISeriesPrimitive, Logical, Time } from "lightweight-charts";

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


export class DrawingOverlay implements ISeriesPrimitive<Time> {
  bars: Bar[] = [];
  drawings: Drawing[] = [];
  selected?: Drawing;
  preview?: Drawing;
  draft?: Draft;
  tool: Tool = "pan";
  step = 60000;
  requestUpdate?: () => void;
  onDraw?: () => void;
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly views;

  constructor(private chart: IChartApi, readonly series: CandleSeries, color: string) {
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
        const canvas = { context, width: mediaSize.width, color, line, dot, series: this.series, coordinates: (anchor: Anchor) => this.coordinates(anchor) };
        for (const saved of this.drawings) {
          const selected = saved === this.selected;
          const drawing = selected && this.preview ? this.preview : saved;
          drawingTool(drawing.kind)?.render(drawing, canvas, selected);
        }
        if (this.draft) drawingTools[this.tool]?.renderDraft?.(canvas, this.draft);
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
    const point = { x, y };
    const part = selected && drawingTool(selected.kind)?.handle?.(selected, this, point);
    if (selected && part) return { drawing: selected, part };
    let best: Drawing | undefined;
    let distance = 7;
    for (const drawing of this.drawings) {
      const gap = drawingTool(drawing.kind)?.distance(drawing, this, point) ?? Infinity;
      if (gap <= distance) { best = drawing; distance = gap; }
    }
    if (best) return { drawing: best, part: "body" };
  }
}