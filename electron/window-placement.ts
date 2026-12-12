import type { Point, Rectangle } from "electron";

export function containsPoint(bounds: Rectangle, point: Point): boolean {
  return point.x >= bounds.x && point.x < bounds.x + bounds.width &&
    point.y >= bounds.y && point.y < bounds.y + bounds.height;
}

export function fitWindow(bounds: Rectangle, area: Rectangle): Rectangle {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: Math.min(Math.max(bounds.x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(bounds.y, area.y), area.y + area.height - height),
    width, height
  };
}

export function restoreWindowBounds(bounds: Rectangle, primaryArea: Rectangle, otherAreas: Rectangle[]): Rectangle {
  let bestArea = primaryArea;
  let bestOverlap = 0;
  for (const area of [primaryArea, ...otherAreas]) {
    const width = Math.max(0, Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x));
    const height = Math.max(0, Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y));
    const overlap = width * height;
    if (overlap > bestOverlap) {
      bestArea = area;
      bestOverlap = overlap;
    }
  }
  if (bestOverlap) return fitWindow(bounds, bestArea);
  const width = Math.min(bounds.width, primaryArea.width);
  const height = Math.min(bounds.height, primaryArea.height);
  return {
    x: primaryArea.x + Math.floor((primaryArea.width - width) / 2),
    y: primaryArea.y + Math.floor((primaryArea.height - height) / 2),
    width, height
  };
}
