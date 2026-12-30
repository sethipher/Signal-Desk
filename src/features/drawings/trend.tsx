import { defineDrawing } from "./types";

export const trendTool = defineDrawing("trend", {
  label: "Trendline",
  description: "Trendline (choose two points)",
  icon: (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="m6 18 12-12" />
      <circle cx="4.5" cy="19.5" r="1.75" />
      <circle cx="19.5" cy="4.5" r="1.75" />
    </svg>
  ),
  hint: draft => draft ? "Click the endpoint of the trendline" : "Click the starting point of the trendline",
  place(anchor, draft) {
    if (!draft) return { start: anchor };
    return Math.abs(draft.start.t - anchor.t) < 1 ? draft : { kind: "trend", start: draft.start, end: anchor };
  },
  render({ start, end }, canvas, selected) {
    const a = canvas.coordinates(start), b = canvas.coordinates(end);
    if (!a || !b) return;
    canvas.context.strokeStyle = canvas.color;
    canvas.context.fillStyle = canvas.color;
    canvas.context.lineWidth = selected ? 2 : 1;
    canvas.line(a, b);
    if (selected) { canvas.dot(a, 4); canvas.dot(b, 4); }
  },
  renderDraft(canvas, { start, end }) {
    const a = canvas.coordinates(start), b = end && canvas.coordinates(end);
    if (!a) return;
    canvas.context.strokeStyle = canvas.color;
    canvas.context.fillStyle = canvas.color;
    canvas.context.lineWidth = 1;
    if (b) {
      canvas.context.setLineDash([4, 3]);
      canvas.line(a, b);
      canvas.context.setLineDash([]);
    }
    canvas.dot(a, 3);
  },
  handle(drawing, geometry, { x, y }) {
    for (const part of ["start", "end"] as const) {
      const endpoint = geometry.coordinates(drawing[part]);
      if (endpoint && Math.hypot(x - endpoint.x, y - endpoint.y) <= 8) return part;
    }
  },
  distance(drawing, geometry, { x, y }) {
    const a = geometry.coordinates(drawing.start), b = geometry.coordinates(drawing.end);
    if (!a || !b) return Infinity;
    const dx = b.x - a.x, dy = b.y - a.y;
    const fraction = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a.x - fraction * dx, y - a.y - fraction * dy);
  },
  drag(drawing, geometry, part, delta, point) {
    const a = geometry.coordinates(drawing.start), b = geometry.coordinates(drawing.end);
    const start = part === "end" ? drawing.start : a && point(a.x + delta.x, a.y + delta.y);
    const end = part === "start" ? drawing.end : b && point(b.x + delta.x, b.y + delta.y);
    if (start && end) return { kind: "trend", start, end };
  },
  toolbar({ start, end }, geometry) {
    const a = geometry.coordinates(start), b = geometry.coordinates(end);
    if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
});
