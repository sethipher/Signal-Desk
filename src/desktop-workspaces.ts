export const desktopChannels = {
  get: "workspaces:get-windows",
  dropTab: "workspaces:drop-tab",
  changed: "workspaces:windows-changed"
} as const;

export const tabStripHeight = 38;

export interface TabDragPoint { x: number; y: number }
export interface TabDrop { start: TabDragPoint; end: TabDragPoint }

export function isTabDragPoint(value: unknown): value is TabDragPoint {
  if (!value || typeof value !== "object") return false;
  const { x, y } = value as TabDragPoint;
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 100000 && Math.abs(y) <= 100000;
}

export interface DesktopWindows {
  detached: string[];
  docked?: string;
}

export interface DesktopWorkspaces {
  getWindows(): Promise<DesktopWindows>;
  dropTab(id: string, gesture: TabDrop): Promise<boolean>;
  onChange(listener: (windows: DesktopWindows) => void): () => void;
}

declare global {
  interface Window {
    desktopWorkspaces?: DesktopWorkspaces;
  }
}

export function isWorkspaceId(value: unknown): value is string {
  return typeof value === "string" && (value === "workspace-original" ||
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value));
}
