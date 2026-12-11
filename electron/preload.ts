import { contextBridge, ipcRenderer } from "electron";
import { desktopChannels } from "../src/desktop-workspaces";
import type { DesktopWindows, DesktopWorkspaces } from "../src/desktop-workspaces";

const workspaces: DesktopWorkspaces = {
  getWindows: () => ipcRenderer.invoke(desktopChannels.get),
  detach: (id, atCursor) => ipcRenderer.invoke(desktopChannels.detach, id, atCursor),
  dock: (id, atCursor) => ipcRenderer.invoke(desktopChannels.dock, id, atCursor),
  focus: id => ipcRenderer.invoke(desktopChannels.focus, id),
  onChange(listener) {
    const handle = (_event: Electron.IpcRendererEvent, state: DesktopWindows) => listener(state);
    ipcRenderer.on(desktopChannels.changed, handle);
    return () => ipcRenderer.removeListener(desktopChannels.changed, handle);
  }
};

contextBridge.exposeInMainWorld("desktopWorkspaces", workspaces);
