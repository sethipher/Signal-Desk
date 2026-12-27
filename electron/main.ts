import { app, BrowserWindow, Menu, dialog, screen, shell, session } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import * as store from './system/settings-store';
import { sleepSync, takeOverOtherInstances } from "./system/fresh-install";
import { appendLog, registerIpc } from "./ipc";
import { pythonBackend } from "./system/python-backend";
import { setStartWithWindows } from "./system/autostart";
import { destroyTray, installTray, rebuild as rebuildTray } from './system/tray';


process.env.DIST_ELECTRON = __dirname;
process.env.DIST = join(__dirname, '..', 'dist');
process.env.VITE_PUBLIC = app.isPackaged
  ? process.env.DIST
  : join(__dirname, '..', 'public');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.signaldesk.app');
}

let mainWindow: BrowserWindow | null = null;

function iconPath(): string {
  const file = process.platform === 'win32' ? 'tray.ico' : 'tray.png';
  const candidates = [
    app.isPackaged
      ? join(process.resourcesPath, 'app.asar.unpacked', 'resources', file)
      : join(process.cwd(), 'resources', file),
    app.isPackaged
      ? join(process.resourcesPath, file)
      : join(process.cwd(), 'resources', file),
    join(__dirname, '..', 'resources', file),
    join(__dirname, '..', 'resources', 'tray.png'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.focus();
    return mainWindow;
  }
  const state = store.get();
  const bounds = state.windowBounds;
  const primary = screen.getPrimaryDisplay();
  const width = bounds?.width ?? Math.min(1380, primary.workArea.width - 40);
  const height = bounds?.height ?? Math.min(900, primary.workArea.height - 40);
  const onScreen = !!bounds && screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return (
      bounds.x < a.x + a.width && bounds.x + bounds.width > a.x &&
      bounds.y < a.y + a.height && bounds.y + bounds.height > a.y
    );
  });
  const x = onScreen ? bounds!.x : undefined;
  const y = onScreen ? bounds!.y : undefined;

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 1100,
    minHeight: 720,
    x,
    y,
    backgroundColor: '#0A0A0F',
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, target) => {
    const dev = process.env['VITE_DEV_SERVER_URL'];
    if ((dev && target.startsWith(dev)) || target.startsWith('file://')) return;
    e.preventDefault();
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
  });

  const url = process.env['VITE_DEV_SERVER_URL'];
  if (url) {
    void mainWindow.loadURL(url);
  } else {
    void mainWindow.loadFile(join(process.env.DIST!, 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    if (state.startMinimized && process.argv.includes('--autostart')) {
    } else {
      mainWindow?.show();
      mainWindow?.focus();
    }
  });

  const persistBounds = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized() || mainWindow.isMinimized()) return;
    const b = mainWindow.getBounds();
    const cur = store.get();
    store.save({ ...cur, windowBounds: b });
  };
  mainWindow.on('move', persistBounds);
  mainWindow.on('resize', persistBounds);
  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximizeChange', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximizeChange', false));

  const focusContents = (): void => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus();
  };
  mainWindow.on('show', focusContents);
  mainWindow.on('focus', focusContents);

  mainWindow.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

let quitting = false;

let gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  const evicted = takeOverOtherInstances();
  if (evicted > 0) {
    sleepSync(900); // let the killed instance release the lock
    gotLock = app.requestSingleInstanceLock();
  }
}
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = createMainWindow();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    w.webContents.focus();
  });

  app.whenReady().then(bootstrap);
}

function installCsp(): void {
  if (!app.isPackaged) return;
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    cb({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; " +
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
          "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; " +
          "connect-src 'self' wss://ws-feed.exchange.coinbase.com",
        ],
      },
    });
  });
}

async function bootstrap(): Promise<void> {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }

  // runVersionMaintenance();

  registerIpc();
  installCsp();

  const state = store.load();

  pythonBackend.onStatusChange((info) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) {
        w.webContents.send('backend:info', info);
      }
    }
    rebuildTray({
      openWindow: () => createMainWindow(),
      quit: () => {
        quitting = true;
        app.quit();
      },
    });
  });

  pythonBackend.onLog((entry) => {
    appendLog(entry);
  });

  void pythonBackend.start();

  installTray({
    openWindow: () => createMainWindow(),
    quit: () => {
      quitting = true;
      app.quit();
    },
  });

  if (app.isPackaged) {
    setStartWithWindows(state.startWithWindows);
  }

  const launchedAtLogin =
    (() => {
      try {
        return app.getLoginItemSettings().wasOpenedAtLogin === true;
      } catch {
        return false;
      }
    })() ||
    process.argv.some((a) => a === '--autostart' || a === '--hidden');
  if (!(state.startMinimized && launchedAtLogin)) {
    createMainWindow();
  }
}

app.on('window-all-closed', () => { });

app.on('before-quit', () => {
  quitting = true;
  destroyTray();
  void pythonBackend.stop();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.session.flushStorageData();
});
