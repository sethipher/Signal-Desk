import { app, BrowserWindow, dialog, shell } from "electron";

let mainWindow: BrowserWindow | undefined;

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

async function start() {
  const url = await appUrl();
  const origin = new URL(url).origin;

  mainWindow = new BrowserWindow({
    title: "Signal Desk",
    width: 1440,
    height: 900,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "https://www.tradingview.com/") {
      shell.openExternal(url).catch(console.error);
    }
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event) => {
    if (new URL(event.url).origin !== origin) event.preventDefault();
  });
  await mainWindow.loadURL(url);
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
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
