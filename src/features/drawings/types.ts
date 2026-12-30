import type { Anchor, LineThickness } from "@/model";
import type { SettingsSchema } from "@/components/SettingsModal";
import type { CandleSeries } from "@/components/chart/chartTypes";
import type { ReactNode } from "react";

export interface DrawingKinds {
  level: { kind: "level"; price: number; color?: string; width?: LineThickness };
  trend: { kind: "trend"; start: Anchor; end: Anchor };
}

export type Drawing = DrawingKinds[keyof DrawingKinds];
export type Tool = "pan" | keyof DrawingKinds;
export type Pixel = { x: number; y: number };
export type Draft = { start: Anchor; end?: Anchor };
export type DrawingPart = "body" | "start" | "end";

export interface Geometry {
  series: CandleSeries;
  coordinates(anchor: Anchor): Pixel | undefined;
}

export interface DrawingCanvas extends Geometry {
  context: CanvasRenderingContext2D;
  width: number;
  color: string;
  line(a: Pixel, b: Pixel): void;
  dot(point: Pixel, radius: number): void;
}

interface ToolOptions {
  label: string;
  description: string;
  icon?: ReactNode;
  shortcut?: { keys: string[]; aria: string; matches(event: KeyboardEvent): boolean };
  hint?(draft?: Draft): string;
  place?(anchor: Anchor, draft?: Draft): Drawing | Draft;
  placeAtCursor?(anchor: Anchor): Drawing;
  renderDraft?(canvas: DrawingCanvas, draft: Draft): void;
}

interface DrawingResource<T> {
  update(drawing: T): void;
  dispose(): void;
}

interface DrawingBehavior<T extends Drawing> {
  render(drawing: T, canvas: DrawingCanvas, selected: boolean): void;
  distance(drawing: T, geometry: Geometry, point: Pixel): number;
  handle?(drawing: T, geometry: Geometry, point: Pixel): DrawingPart | undefined;
  drag(drawing: T, geometry: Geometry, part: DrawingPart, delta: Pixel, point: (x: number, y: number) => Anchor | undefined): T | undefined;
  toolbar(drawing: T, geometry: Geometry, width: number): Pixel | undefined;
  attach?(drawing: T, geometry: Geometry): DrawingResource<T>;
  settings?(key: string, drawing: T, onApply: (next: Drawing) => void): SettingsSchema | null;
}

export type DrawingTool = ToolOptions & DrawingBehavior<Drawing>;
export type DrawingToolOptions = ToolOptions;

export function defineDrawing<K extends Drawing["kind"]>(
  kind: K, definition: ToolOptions & DrawingBehavior<DrawingKinds[K]>,
): DrawingTool {
  const matches = (drawing: Drawing): drawing is DrawingKinds[K] => drawing.kind === kind;
  return {
    ...definition,
    render: (drawing, canvas, selected) => { if (matches(drawing)) definition.render(drawing, canvas, selected); },
    distance: (drawing, geometry, point) => matches(drawing) ? definition.distance(drawing, geometry, point) : Infinity,
    handle: definition.handle && ((drawing, geometry, point) => matches(drawing) ? definition.handle?.(drawing, geometry, point) : undefined),
    drag: (drawing, geometry, part, delta, point) => matches(drawing) ? definition.drag(drawing, geometry, part, delta, point) : undefined,
    toolbar: (drawing, geometry, width) => matches(drawing) ? definition.toolbar(drawing, geometry, width) : undefined,
    attach: definition.attach && ((drawing, geometry) => {
      const resource = matches(drawing) ? definition.attach?.(drawing, geometry) : undefined;
      return {
        update(next) { if (resource && matches(next)) resource.update(next); },
        dispose() { resource?.dispose(); }
      };
    }),
    settings: definition.settings && ((key, drawing, onApply) =>
      matches(drawing) ? definition.settings?.(key, drawing, onApply) ?? null : null)
  };
}
