import { LineStyle } from "lightweight-charts";
import { cssColor } from "@/model";
import type { Anchor, Drawing } from "@/model";
import type { LineStyleItem, SettingsSchema } from "@/components/SettingsModal";
import { defineDrawing } from "./types";

const placeLevel = (anchor: Anchor) => ({ kind: "level", price: anchor.price } as const);

export const levelTool = defineDrawing("level", {
  label: "Horizontal level",
  description: "Horizontal level",
  shortcut: {
    keys: ["Alt", "J"],
    aria: "Alt+J",
    matches: event => !event.ctrlKey && !event.metaKey && event.altKey && !event.shiftKey && event.key.toLowerCase() === "j",
  },
  hint: () => "Click a price to place a horizontal level",
  place: placeLevel,
  placeAtCursor: placeLevel,
  attach(drawing, { series }) {
    const priceLine = series.createPriceLine({
      price: drawing.price,
      color: drawing.color || cssColor("--primary"),
      lineWidth: drawing.width ?? 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
    });
    return {
      update: next => priceLine.applyOptions({ price: next.price }),
      dispose: () => series.removePriceLine(priceLine)
    };
  },
  render(drawing, canvas, selected) {
    if (!selected) return;
    const y = canvas.series.priceToCoordinate(drawing.price);
    if (y === null) return;
    const color = drawing.color || canvas.color;
    canvas.context.strokeStyle = color;
    canvas.context.fillStyle = color;
    canvas.context.lineWidth = Math.max(drawing.width ?? 1, 2);
    canvas.line({ x: 0, y }, { x: canvas.width, y });
    canvas.dot({ x: canvas.width / 2, y }, 4);
  },
  distance(drawing, { series }, point) {
    const y = series.priceToCoordinate(drawing.price);
    return y === null ? Infinity : Math.abs(point.y - y);
  },
  drag(drawing, { series }, _part, delta) {
    const origin = series.priceToCoordinate(drawing.price);
    const price = origin === null ? null : series.coordinateToPrice(origin + delta.y);
    if (price !== null) return { ...drawing, price };
  },
  toolbar(drawing, { series }, width) {
    const y = series.priceToCoordinate(drawing.price);
    if (y !== null) return { x: width / 2, y };
  },
  settings: buildLevelSettings
});

function buildLevelSettings(
  key: string,
  drawing: Extract<Drawing, { kind: "level" }>,
  onApply: (next: Extract<Drawing, { kind: "level" }>) => void
): SettingsSchema {
  const defaultColor = cssColor("--primary");
  const style: LineStyleItem = {
    value: drawing.price,
    color: drawing.color || defaultColor,
    width: drawing.width ?? 1,
    visible: true,
  };
  return {
    key,
    title: "Horizontal level",
    description: "Configure horizontal level color and line thickness.",
    tabs: [
      {
        id: "style",
        label: "Style",
        fields: [{ key: "style", kind: "line-style", label: "Line" }],
      },
    ],
    values: { style },
    defaults: {
      style: { value: drawing.price, color: defaultColor, width: 1, visible: true },
    },
    onApply: next => {
      const updated = next.style as LineStyleItem;
      onApply({ ...drawing, color: updated.color, width: updated.width });
    },
  };
}
