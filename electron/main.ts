import { app, BrowserWindow, dialog, ipcMain, screen, shell } from "electron";
import type { IpcMainInvokeEvent, Rectangle } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { desktopChannels, isWorkspaceId } from "../src/desktop-workspaces";
import type { DesktopWindows } from "../src/desktop-workspaces";
import { containsPoint, fitWindow, restoreWindowBounds } from "./window-placement";
import { readWindowSession, writeWindowSession } from "./window-session";
import type { SavedWindow, WindowSession } from "./window-session";

let mainWindow: BrowserWindow | undefined;
let quitting = false;
let sessionPath: string | undefined;
let sessionSave: ReturnType<typeof setTimeout> | undefined;
const detached = new Map<string, BrowserWindow>();
const preload = join(dirname(fileURLToPath(import.meta.url)), "preload.cjs");

function windowGeometry(window: BrowserWindow): SavedWindow {
  return {
    bounds: window.getNormalBounds(),
    mode: window.isFullScreen() ? "fullscreen" : window.isMaximized() ? "maximized" : "normal"
  };
}

function saveWindows() {
  clearTimeout(sessionSave);
  if (!sessionPath || !mainWindow || mainWindow.isDestroyed()) return;
  const windows: WindowSession = { version: 1, main: windowGeometry(mainWindow), detached: [] };
  for (const [id, window] of detached) {
    if (!window.isDestroyed()) windows.detached.push({ id, window: windowGeometry(window) });
  }
  try { writeWindowSession(sessionPath, windows); }
  catch (error) { console.error("Could not save Signal Desk window placement", error); }
}

function scheduleSave() {
  if (quitting) return;
  clearTimeout(sessionSave);
  sessionSave = setTimeout(saveWindows, 150);
  sessionSave.unref();
}

function applySavedMode(window: BrowserWindow, mode: SavedWindow["mode"]) {
  if (mode === "maximized") window.maximize();
  if (mode === "fullscreen") window.setFullScreen(true);
}

function boundsOnDisplay(saved: SavedWindow) {
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter(display => display.id !== primary.id);
  return restoreWindowBounds(saved.bounds, primary.workArea, others.map(display => display.workArea));
}

async function appUrl(): Promise<string> {
  if (process.env.VITE_DEV_SERVER_URL) {
    const devUrl = new URL(process.env.VITE_DEV_SERVER_URL);
    if (devUrl.hostname === "localhost") devUrl.hostname = "127.0.0.1";
    if (devUrl.protocol !== "http:" || devUrl.hostname !== "127.0.0.1") {
      throw new Error("Signal Desk requires a local Vite server on 127.0.0.1.");
    }
    return devUrl.href;
  }

  const { preview } = await import("vite");
  const server = await preview({ root: app.getAppPath() });
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("Vite did not provide a local Signal Desk URL.");
  return url;
}

function makeWindow(origin: string, bounds: Partial<Rectangle> = {}) {
  const window = new BrowserWindow({
    title: "Signal Desk", width: 1440, height: 900, ...bounds,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload
    }
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "https://www.tradingview.com/") {
      shell.openExternal(url).catch(console.error);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => {
    if (new URL(event.url).origin !== origin) event.preventDefault();
  });
  window.on("move", scheduleSave);
  window.on("resize", scheduleSave);
  window.on("maximize", scheduleSave);
  window.on("unmaximize", scheduleSave);
  window.on("enter-full-screen", scheduleSave);
  window.on("leave-full-screen", scheduleSave);
  return window;
}

function windowState(docked?: string): DesktopWindows {
  return { detached: [...detached.keys()], docked };
}

function notifyPrimary(docked?: string) {
  if (!mainWindow?.isDestroyed() && !quitting) mainWindow?.webContents.send(desktopChannels.changed, windowState(docked));
}

function focusWindow(window: BrowserWindow | undefined) {
  if (!window || window.isDestroyed()) return false;
  if (window.isMinimized()) window.restore();
  window.focus();
  return true;
}

async function start() {
  const url = await appUrl();
  const origin = new URL(url).origin;
  sessionPath = join(app.getPath("userData"), "workspace-windows.json");
  const saved = readWindowSession(sessionPath);
  mainWindow = makeWindow(origin, saved.main && boundsOnDisplay(saved.main));
  mainWindow.on("close", event => {
    if (quitting) return;
    event.preventDefault();
    app.quit();
  });
  if (saved.main) applySavedMode(mainWindow, saved.main.mode);

  function trusted(event: IpcMainInvokeEvent) {
    return event.senderFrame === event.sender.mainFrame && new URL(event.senderFrame.url).origin === origin;
  }
  function fromPrimary(event: IpcMainInvokeEvent) {
    return trusted(event) && event.sender === mainWindow?.webContents;
  }
  function openDetached(id: string, bounds: Rectangle, mode: SavedWindow["mode"] = "normal") {
    const child = makeWindow(origin, bounds);
    detached.set(id, child);
    child.on("closed", () => {
      detached.delete(id);
      notifyPrimary(id);
      scheduleSave();
    });
    applySavedMode(child, mode);
    const target = new URL(url);
    target.searchParams.set("workspace", id);
    notifyPrimary();
    scheduleSave();
    void child.loadURL(target.href).catch(error => {
      if (!child.isDestroyed()) {
        console.error("Could not load workspace window", error);
        child.close();
      }
    });
  }

  ipcMain.handle(desktopChannels.get, event => trusted(event) ? windowState() : { detached: [] });
  ipcMain.handle(desktopChannels.detach, (event, id: unknown, atCursor: unknown) => {
    if (!fromPrimary(event) || !isWorkspaceId(id) || quitting || !mainWindow) return false;
    if (detached.has(id)) return focusWindow(detached.get(id));
    const cursor = screen.getCursorScreenPoint();
    const primary = mainWindow.getBounds();
    if (atCursor === true && containsPoint(primary, cursor)) return false;
    const point = atCursor === true ? cursor : { x: primary.x + 56, y: primary.y + 42 };
    const area = screen.getDisplayNearestPoint(point).workArea;
    const bounds = fitWindow({ ...point, width: Math.min(primary.width, 1200), height: Math.min(primary.height, 820) }, area);
    openDetached(id, bounds);
    return true;
  });
  ipcMain.handle(desktopChannels.dock, (event, id: unknown, atCursor: unknown) => {
    if (!trusted(event) || !isWorkspaceId(id) || !mainWindow || quitting) return false;
    const child = detached.get(id);
    if (!child || (event.sender !== child.webContents && !fromPrimary(event))) return false;
    if (atCursor === true && !containsPoint(mainWindow.getBounds(), screen.getCursorScreenPoint())) return false;
    child.close();
    focusWindow(mainWindow);
    return true;
  });
  ipcMain.handle(desktopChannels.focus, (event, id: unknown) =>
    fromPrimary(event) && isWorkspaceId(id) && focusWindow(detached.get(id)));

  for (const entry of saved.detached) openDetached(entry.id, boundsOnDisplay(entry.window), entry.window.mode);
  await mainWindow.loadURL(url);
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => { focusWindow(mainWindow); });
  app.on("before-quit", () => {
    quitting = true;
    saveWindows();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.session.flushStorageData();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start).catch((error: unknown) => {
    console.error(error);
    dialog.showErrorBox("Signal Desk could not start", error instanceof Error ? error.message : String(error));
    app.exit(1);
  });
} else {
  app.quit();
}
