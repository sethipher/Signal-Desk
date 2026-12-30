import type { Bar } from "@shared/types";
import type { IChartApi, Logical, MouseEventParams, Time } from "lightweight-charts";
import { cssColor } from "@/model";
import type { Anchor, Drawing, Interval } from "@/model";
import { intervals } from "@/features/market/bars";
import type { CandleSeries, ChartProps } from "@/components/chart/chartTypes";
import { DrawingOverlay, timeAt } from "./DrawingOverlay";
import type { DrawingHit } from "./DrawingOverlay";
import { drawingTool, drawingTools } from "./registry";
import type { Pixel } from "./types";

export function createDrawingsController(
  chart: IChartApi, candles: CandleSeries, host: HTMLElement,
  latest: { current: ChartProps }, getToolbar: () => HTMLDivElement | null,
  setSelected: (drawing?: Drawing) => void,
) {
  const overlay = new DrawingOverlay(chart, candles, cssColor("--primary"));
  candles.attachPrimitive(overlay);
  const scale = chart.timeScale();
  const resources = new Map<Drawing, { update(drawing: Drawing): void; dispose(): void }>();
  const updateToolbar = () => {
    const el = getToolbar();
    if (!el) return;
    const active = overlay.preview ?? overlay.selected;
    if (!active || !latest.current.active || latest.current.tool !== "pan" || !overlay.bars.length) {
      if (el.dataset.pos !== "hidden") {
        el.style.visibility = "hidden";
        el.style.pointerEvents = "none";
        el.dataset.pos = "hidden";
      }
      return;
    }
    const { width, height } = chart.paneSize(0);
    const anchorPoint = drawingTool(active.kind)?.toolbar(active, overlay, width);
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
  overlay.onDraw = updateToolbar;
  const select = (drawing?: Drawing) => {
    overlay.selected = drawing;
    setSelected(drawing);
    overlay.requestUpdate?.();
    updateToolbar();
  };
  const insidePane = (x: number, y: number) => {
    const { width, height } = chart.paneSize(0);
    return x >= 0 && y >= 0 && x < width && y < height;
  };
  const point = (x: number, y: number): Anchor | undefined => {
    const data = overlay.bars;
    if (!data.length) return;
    const price = candles.coordinateToPrice(y);
    const origin = scale.logicalToCoordinate(0 as Logical), next = scale.logicalToCoordinate(1 as Logical);
    if (price === null || origin === null || next === null || next === origin) return;
    const logical = (x - origin) / (next - origin);
    return { t: timeAt(data, logical, overlay.step), price };
  };
  const crosshair = (event: MouseEventParams<Time>) => {
    if (overlay.draft?.start) {
      const end = event.point && event.paneIndex === 0 ? point(event.point.x, event.point.y) : undefined;
      overlay.draft = { start: overlay.draft.start, end };
      overlay.requestUpdate?.();
    }
  };
  let pointer: (Pixel & { id: number; hit?: DrawingHit }) | undefined;
  const cancelDrag = () => {
    const previous = pointer;
    pointer = undefined;
    if (previous && host.hasPointerCapture(previous.id)) host.releasePointerCapture(previous.id);
    const drawing = previous?.hit?.drawing;
    if (drawing) resources.get(drawing)?.update(drawing);
    overlay.preview = undefined;
    host.classList.remove("dragging");
    overlay.requestUpdate?.();
  };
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
    const hit = overlay.hit(x, y);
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
    publishCursor(inPane ? point(x, y) ?? null : null);
    const hit = pointer?.id === event.pointerId ? pointer.hit : undefined;
    if (!hit || !pointer) {
      host.classList.toggle("drawing-hover", latest.current.tool === "pan" && inPane && !!overlay.hit(x, y));
      return;
    }
    const dx = x - pointer.x, dy = y - pointer.y;
    if (!overlay.preview && Math.hypot(dx, dy) < 3) return;
    const { drawing, part } = hit;
    const replacement = drawingTool(drawing.kind)?.drag(drawing, overlay, part, { x: dx, y: dy }, point);
    if (!replacement) return;
    overlay.preview = replacement;
    resources.get(drawing)?.update(replacement);
    overlay.requestUpdate?.();
  };
  const pointerUp = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    const { hit, x, y } = pointer;
    if (hit) {
      pointerMove(event);
      const replacement = overlay.preview;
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
    if (!anchor) return;
    const tool = drawingTools[latest.current.tool];
    const result = tool?.place?.(anchor, overlay.draft);
    if (!result) return;
    if ("kind" in result) {
      clearDraft();
      latest.current.onPlaceDrawing(result);
    } else {
      overlay.draft = result;
      latest.current.onDrawingHint(tool.hint?.(result));
      overlay.requestUpdate?.();
    }
  };
  function clearDraft() {
    overlay.draft = undefined;
    latest.current.onDrawingHint(undefined);
    overlay.requestUpdate?.();
  }
  const keyDown = (event: KeyboardEvent) => {
    if (drawingTools.pan.shortcut?.matches(event)) {
      clearDraft();
      cancelDrag();
      select();
    } else if ((event.key === "Delete" || event.key === "Backspace") && overlay.selected) {
      event.preventDefault();
      const drawing = overlay.selected;
      cancelDrag();
      select();
      latest.current.onDrawingChange(drawing);
    }
  };
  let cursor: Anchor | null = null;
  function publishCursor(anchor: Anchor | null) {
    if (cursor?.t === anchor?.t && cursor?.price === anchor?.price) return;
    cursor = anchor;
    latest.current.onCursorAnchor?.(anchor);
  }
  const clearHover = () => {
    host.classList.remove("drawing-hover");
    publishCursor(null);
  };
  host.addEventListener("pointerdown", pointerDown, true);
  host.addEventListener("pointermove", pointerMove);
  host.addEventListener("pointerup", pointerUp);
  host.addEventListener("pointercancel", cancelDrag);
  host.addEventListener("lostpointercapture", cancelDrag);
  host.addEventListener("pointerleave", clearHover);
  host.addEventListener("keydown", keyDown);

  chart.subscribeCrosshairMove(crosshair);
  return {
    select, cancelDrag, clearDraft, clearHover,
    updateData(bars: Bar[], interval: Interval) {
      overlay.bars = bars;
      overlay.step = intervals[interval] * 1000;
      overlay.requestUpdate?.();
    },
    updateDrawings(drawings: Drawing[]) {
      for (const [drawing, resource] of resources) {
        if (drawings.includes(drawing)) continue;
        resource.dispose();
        resources.delete(drawing);
      }
      for (const drawing of drawings) {
        if (resources.has(drawing)) continue;
        const resource = drawingTool(drawing.kind)?.attach?.(drawing, overlay);
        if (resource) resources.set(drawing, resource);
      }
      if (overlay.selected && !drawings.includes(overlay.selected)) {
        cancelDrag();
        select();
      }
      overlay.drawings = drawings;
      overlay.requestUpdate?.();
    },
    updateTool() {
      const { active, tool } = latest.current;
      if (!active || overlay.tool !== tool) clearDraft();
      overlay.tool = tool;
      const pan = tool === "pan";
      chart.applyOptions({ handleScroll: { pressedMouseMove: pan, horzTouchDrag: pan } });
      if (!active || !pan) {
        // A placement pointer can activate an inactive pane before pointerup.
        if (pan || pointer?.hit) cancelDrag();
        select();
      }
    },
    requestUpdate: () => overlay.requestUpdate?.(),
    dispose() {
      host.removeEventListener("pointerdown", pointerDown, true);
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerup", pointerUp);
      host.removeEventListener("pointercancel", cancelDrag);
      host.removeEventListener("lostpointercapture", cancelDrag);
      host.removeEventListener("pointerleave", clearHover);
      host.removeEventListener("keydown", keyDown);
      cancelDrag();
      chart.unsubscribeCrosshairMove(crosshair);
      latest.current.onCursorAnchor?.(null);
      for (const resource of resources.values()) resource.dispose();
      resources.clear();
      candles.detachPrimitive(overlay);
    },
  };
}
