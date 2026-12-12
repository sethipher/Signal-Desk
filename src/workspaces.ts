export interface WorkspaceTab {
  id: string;
  name: string;
}

export interface WorkspaceTabs {
  tabs: WorkspaceTab[];
  active: string;
}

export const originalWorkspace = "workspace-original";
export const workspaceTabsKey = "signal-desk-workspaces-v1";
export const workspaceKey = (id: string) => `signal-desk-workspace:${id}`;
export const maxWorkspaceName = 48;

export function readWorkspaceTabs(raw: string | null): WorkspaceTabs {
  try {
    const saved: WorkspaceTabs = JSON.parse(raw ?? "null");
    if (Array.isArray(saved?.tabs) && saved.tabs.length) {
      const ids = new Set<string>();
      const tabs = saved.tabs.filter(tab => {
        if (!tab || typeof tab.id !== "string" || !tab.id || typeof tab.name !== "string" || !tab.name.trim() || ids.has(tab.id)) return false;
        ids.add(tab.id);
        return true;
      });
      if (tabs.length) return { tabs, active: ids.has(saved.active) ? saved.active : tabs[0].id };
    }
  } catch {}
  return { tabs: [{ id: originalWorkspace, name: "Chart 1" }], active: originalWorkspace };
}

export function addWorkspaceTab(state: WorkspaceTabs, id: string): WorkspaceTabs {
  let number = 1;
  while (state.tabs.some(tab => tab.name === `Chart ${number}`)) number++;
  return { tabs: [...state.tabs, { id, name: `Chart ${number}` }], active: id };
}

export function renameWorkspaceTab(state: WorkspaceTabs, id: string, name: string): WorkspaceTabs {
  const trimmed = name.trim().slice(0, maxWorkspaceName);
  if (!trimmed) return state;
  return { ...state, tabs: state.tabs.map(tab => tab.id === id ? { ...tab, name: trimmed } : tab) };
}

export function closeWorkspaceTab(state: WorkspaceTabs, id: string): WorkspaceTabs {
  const index = state.tabs.findIndex(tab => tab.id === id);
  if (index < 0 || state.tabs.length === 1) return state;
  const tabs = state.tabs.filter(tab => tab.id !== id);
  const active = state.active === id ? tabs[Math.min(index, tabs.length - 1)].id : state.active;
  return { tabs, active };
}

export function dockedWorkspaceTabs(state: WorkspaceTabs, detached: string[]): WorkspaceTabs {
  const tabs = state.tabs.filter(tab => !detached.includes(tab.id));
  const active = tabs.find(tab => tab.id === state.active)?.id ?? tabs[0]?.id ?? "";
  return { tabs, active };
}

export function moveWorkspaceTab(state: WorkspaceTabs, from: string, before: string | null): WorkspaceTabs {
  const moving = state.tabs.find(tab => tab.id === from);
  if (!moving || from === before || (before !== null && !state.tabs.some(tab => tab.id === before))) return state;
  const tabs = state.tabs.filter(tab => tab.id !== from);
  tabs.splice(before === null ? tabs.length : tabs.findIndex(tab => tab.id === before), 0, moving);
  return { ...state, tabs };
}

export function readStorage(key: string): string | null {
  try { return localStorage.getItem(key); }
  catch { return null; }
}
