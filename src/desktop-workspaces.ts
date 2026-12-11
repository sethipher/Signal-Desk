export const desktopChannels = {
  get: "workspaces:get-windows",
  detach: "workspaces:detach",
  dock: "workspaces:dock",
  focus: "workspaces:focus",
  changed: "workspaces:windows-changed"
} as const;

export const workspaceDragType = "application/x-signal-desk-workspace";

export interface DesktopWindows {
  detached: string[];
  docked?: string;
}

export interface DesktopWorkspaces {
  getWindows(): Promise<DesktopWindows>;
  detach(id: string, atCursor: boolean): Promise<boolean>;
  dock(id: string, atCursor: boolean): Promise<boolean>;
  focus(id: string): Promise<boolean>;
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
