import { useCallback, useSyncExternalStore } from "react";
import { readWorkspace, storageKey } from "./model";
import type { Workspace } from "./model";
import { originalWorkspace, readStorage, workspaceKey } from "./workspaces";

const localEvent = "signal-desk:storage";
const unsaved = new Map<string, string>();
const workspaces = new Map<string, { raw: string | null; state: Workspace }>();

export function getStored(key: string): string | null {
  return unsaved.get(key) ?? readStorage(key);
}

export function setStored(key: string, value: unknown): boolean {
  const raw = JSON.stringify(value);
  let saved = true;
  try {
    localStorage.setItem(key, raw);
    unsaved.delete(key);
  } catch {
    saved = false;
    unsaved.set(key, raw);
  }
  window.dispatchEvent(new CustomEvent(localEvent, { detail: key }));
  return saved;
}

export function removeStored(key: string) {
  unsaved.delete(key);
  try { localStorage.removeItem(key); } catch {}
  window.dispatchEvent(new CustomEvent(localEvent, { detail: key }));
}

export function useStored(key: string, fallbackKey?: string) {
  const subscribe = useCallback((changed: () => void) => {
    const remote = (event: StorageEvent) => {
      if (event.key === key || event.key === fallbackKey || event.key === null) changed();
    };
    const local = (event: Event) => {
      if ((event as CustomEvent<string>).detail === key) changed();
    };
    window.addEventListener("storage", remote);
    window.addEventListener(localEvent, local);
    return () => {
      window.removeEventListener("storage", remote);
      window.removeEventListener(localEvent, local);
    };
  }, [key, fallbackKey]);
  const snapshot = () => getStored(key) ?? (fallbackKey ? getStored(fallbackKey) : null);
  return useSyncExternalStore(subscribe, snapshot);
}

export function getWorkspace(id: string): Workspace {
  const raw = getStored(workspaceKey(id)) ?? (id === originalWorkspace ? getStored(storageKey) : null);
  return workspaceSnapshot(id, raw);
}

export function workspaceSnapshot(id: string, raw: string | null): Workspace {
  const cached = workspaces.get(id);
  if (cached?.raw === raw) return cached.state;
  const state = readWorkspace(raw, location.protocol === "file:");
  workspaces.set(id, { raw, state });
  return state;
}

export function editWorkspace(id: string, edit: (state: Workspace) => Workspace): boolean {
  const previous = getWorkspace(id);
  const next = edit(previous);
  if (next === previous) return true;
  workspaces.set(id, { raw: JSON.stringify(next), state: next });
  return setStored(workspaceKey(id), next);
}

export async function serializeWorkspaceEdits(edit: () => void) {
  if (navigator.locks) await navigator.locks.request("signal-desk:workspace-edits", edit);
  else edit();
}
