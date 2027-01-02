import { contextBridge, ipcRenderer } from "electron";
import type {
    AppState,
    BackendInfo,
    LogEntry,
    SignalDeskApi
} from "../shared/types";

const sub = <T>(channel: string, cb: (val: T) => void): (() => void) => {
    const handler = (_e: unknown, val: T) => cb(val);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
};

const api: SignalDeskApi = {
    forecast: {
        run: (request) => ipcRenderer.invoke("forecast:run", request),
    },
    market: {
        status: () => ipcRenderer.invoke("market:status"),
        bars: (request) => ipcRenderer.invoke("market:bars", request),
        trades: (symbol) => ipcRenderer.invoke("market:trades", symbol),
        symbols: (force?: boolean) => ipcRenderer.invoke("market:symbols", force),
        credentials: () => ipcRenderer.invoke("market:credentials"),
        saveCredentials: (request) => ipcRenderer.invoke("market:saveCredentials", request),
        clearCredentials: () => ipcRenderer.invoke("market:clearCredentials"),
        testCredentials: (request) => ipcRenderer.invoke("market:testCredentials", request),
    },
    app: {
        version: () => ipcRenderer.invoke("app:version"),
        openExternal: (url) => ipcRenderer.invoke("app:openExternal", url),
        showItemInFolder: (p) => ipcRenderer.invoke("app:showItemInFolder", p),
        getUserDataPath: () => ipcRenderer.invoke("app:getUserDataPath"),
        factoryReset: () => ipcRenderer.invoke("app:factoryReset"),
        onDataReset: (cb) => sub<unknown>("data:reset", cb),
    },
    state: {
        get: (): Promise<AppState> => ipcRenderer.invoke("state:get"),
        onChange: (cb) => sub<AppState>("state:changed", cb),
        setStartMinimized: (v) => ipcRenderer.invoke("state:setStartMinimized", v),
        setDesktopNotifications: (v) => ipcRenderer.invoke("state:setDesktopNotifications", v),
        setStartWithWindows: (v) =>
            ipcRenderer.invoke("state:setStartWithWindows", v),
        acceptDisclaimer: () => ipcRenderer.invoke("state:acceptDisclaimer"),
    },
    backend: {
        info: (): Promise<BackendInfo> => ipcRenderer.invoke("backend:info"),
        start: () => ipcRenderer.invoke("backend:start"),
        stop: () => ipcRenderer.invoke("backend:stop"),
        restart: () => ipcRenderer.invoke("backend:restart"),
        onInfo: (cb) => sub<BackendInfo>("backend:info", cb),
        runOnce: (action) => ipcRenderer.invoke("backend:runOnce", action),
    },
    logs: {
        tail: (limit?: number): Promise<LogEntry[]> =>
            ipcRenderer.invoke("logs:tail", limit),
        onAppend: (cb) => sub<LogEntry>("logs:append", cb),
        clear: () => ipcRenderer.invoke("logs:clear"),
        openFolder: () => ipcRenderer.invoke("logs:openFolder"),
    },
    window: {
        minimize: () => ipcRenderer.send("window:minimize"),
        maximize: () => ipcRenderer.send("window:maximize"),
        close: () => ipcRenderer.send("window:close"),
        isMaximized: () => ipcRenderer.invoke("window:isMaximized"),
        onMaximizeChange: (cb) => sub<boolean>("window:maximizeChange", cb),
    },
};

contextBridge.exposeInMainWorld("signal", api);
