import { contextBridge, ipcRenderer } from "electron";
import { desktopChannels } from "../src/desktop-workspaces";
import type { DesktopWindows, DesktopWorkspaces } from "../src/desktop-workspaces";

const workspaces: DesktopWorkspaces = {
  getWindows: () => ipcRenderer.invoke(desktopChannels.get),
  dropTab: (id, gesture) => ipcRenderer.invoke(desktopChannels.dropTab, id, gesture),
  onChange(listener) {
    const handle = (_event: Electron.IpcRendererEvent, state: DesktopWindows) => listener(state);
    ipcRenderer.on(desktopChannels.changed, handle);
    return () => ipcRenderer.removeListener(desktopChannels.changed, handle);
  }
};

contextBridge.exposeInMainWorld("desktopWorkspaces", workspaces);
