import { readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Rectangle } from "electron";
import { isWorkspaceId } from "../src/desktop-workspaces.ts";

export interface SavedWindow {
  bounds: Rectangle;
  mode: "normal" | "maximized" | "fullscreen";
}

export interface WindowSession {
  version: 1;
  main?: SavedWindow;
  detached: Array<{ id: string; window: SavedWindow }>;
}

function readWindow(value?: SavedWindow): SavedWindow | undefined {
  const bounds = value?.bounds;
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) ||
      bounds.width < 1 || bounds.height < 1) return;
  const mode = value.mode === "maximized" || value.mode === "fullscreen" ? value.mode : "normal";
  return { bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, mode };
}

export function readWindowSession(path: string): WindowSession {
  const initial: WindowSession = { version: 1, detached: [] };
  try {
    const value: WindowSession = JSON.parse(readFileSync(path, "utf8"));
    if (value?.version !== 1) return initial;
    const ids = new Set<string>();
    const detached: WindowSession["detached"] = [];
    if (Array.isArray(value.detached)) {
      for (const entry of value.detached) {
        if (!isWorkspaceId(entry?.id) || ids.has(entry.id)) continue;
        const window = readWindow(entry.window);
        if (!window) continue;
        ids.add(entry.id);
        detached.push({ id: entry.id, window });
      }
    }
    return { version: 1, main: readWindow(value.main), detached };
  } catch {
    return initial;
  }
}

export function writeWindowSession(path: string, session: WindowSession) {
  const temporary = path + ".tmp";
  writeFileSync(temporary, JSON.stringify(session), "utf8");
  renameSync(temporary, path);
}
