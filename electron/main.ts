import { app, BrowserWindow, dialog, ipcMain, screen, shell } from "electron";
import type { IpcMainInvokeEvent, Rectangle } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { desktopChannels, isTabDragPoint, isWorkspaceId, tabStripHeight } from "../src/desktop-workspaces";
import type { DesktopWindows, TabDrop } from "../src/desktop-workspaces";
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
    ...(process.platform === "win32" ? {
      titleBarStyle: "hidden" as const,
      titleBarOverlay: { color: "#0c0c0c", symbolColor: "#f0f0e9", height: tabStripHeight }
    } : {}),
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
  ipcMain.handle(desktopChannels.dropTab, (event, id: unknown, gesture?: TabDrop) => {
    if (!trusted(event) || !isWorkspaceId(id) || !mainWindow || quitting) return false;
    if (!isTabDragPoint(gesture?.start) || !isTabDragPoint(gesture?.end)) return false;
    const source = BrowserWindow.fromWebContents(event.sender);
    if (!source) return false;
    const content = source.getContentBounds();
    const zoom = event.sender.getZoomFactor();
    const toScreen = ({ x, y }: TabDrop["start"]) => ({
      x: Math.round(content.x + x * zoom), y: Math.round(content.y + y * zoom)
    });
    const start = toScreen(gesture.start);
    const end = toScreen(gesture.end);
    const primary = mainWindow.getContentBounds();
    const strip = { ...primary, height: tabStripHeight };
    const child = detached.get(id);
    const area = screen.getDisplayNearestPoint(end).workArea;
    if (fromPrimary(event)) {
      if (child || !containsPoint(strip, start) || containsPoint({ ...strip, height: tabStripHeight + 24 }, end)) return false;
      openDetached(id, fitWindow({
        x: Math.round(end.x - 48), y: Math.round(end.y - 18),
        width: Math.min(primary.width, 1200), height: Math.min(primary.height, 820)
      }, area));
      return true;
    }
    if (!child || event.sender !== child.webContents) return false;
    const childBounds = child.getContentBounds();
    if (!containsPoint({ ...childBounds, height: tabStripHeight }, start)) return false;
    if (mainWindow.isVisible() && !mainWindow.isMinimized() &&
        containsPoint(strip, end) && !containsPoint(childBounds, end)) {
      child.close();
      focusWindow(mainWindow);
    } else if (!child.isFullScreen()) {
      const bounds = child.getNormalBounds();
      if (child.isMaximized()) child.unmaximize();
      child.setBounds(fitWindow({
        ...bounds, x: Math.round(bounds.x + end.x - start.x), y: Math.round(bounds.y + end.y - start.y)
      }, area));
    }
    return true;
  });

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
