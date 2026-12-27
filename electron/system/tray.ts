// System tray: lets the app keep running (watcher + trading) with no window,
// and toggles auto-copy. Menu is rebuilt when auto-copy changes so the
// Pause/Resume label stays correct.
import { app, Menu, Tray, nativeImage } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { TrayHandlers } from '../../shared/types';

let tray: Tray | null = null;

function iconPath(): string | null {
  const file = process.platform === 'win32' ? 'tray.ico' : 'tray.png';
  const candidates = [
    app.isPackaged
      ? join(process.resourcesPath, 'app.asar.unpacked', 'resources', file)
      : join(process.cwd(), 'resources', file),
    app.isPackaged
      ? join(process.resourcesPath, 'resources', file)
      : join(app.getAppPath(), 'resources', file),
    join(__dirname, '..', 'resources', file), // bundled to dist-electron -> repo root
    ...(file !== 'tray.png'
      ? [
          app.isPackaged
            ? join(process.resourcesPath, 'app.asar.unpacked', 'resources', 'tray.png')
            : join(app.getAppPath(), 'resources', 'tray.png'),
          join(__dirname, '..', 'resources', 'tray.png'),
        ]
      : []),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

export function installTray(handlers: TrayHandlers): Tray {
  if (tray && !tray.isDestroyed()) return tray;
  const resolved = iconPath();
  if (!resolved) {
    console.warn('[tray] icon file not found in resources/');
    tray = new Tray(nativeImage.createEmpty());
  } else if (process.platform === 'win32' && resolved.toLowerCase().endsWith('.ico')) {
    tray = new Tray(resolved);
  } else {
    const img = nativeImage.createFromPath(resolved);
    if (img.isEmpty()) {
      console.warn(`[tray] failed to load icon from ${resolved}`);
      tray = new Tray(nativeImage.createEmpty());
    } else {
      const size = img.getSize();
      tray = new Tray(size.width > 32 || size.height > 32 ? img.resize({ width: 32, height: 32 }) : img);
    }
  }
  tray.setToolTip('Signal Desk');
  tray.on('click', () => handlers.openWindow());
  tray.on('double-click', () => handlers.openWindow());
  rebuild(handlers);
  return tray;
}

export function rebuild(handlers: TrayHandlers): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Open Signal Desk', click: () => handlers.openWindow() },
    { type: 'separator' },
    { type: 'separator' },
    { label: 'Quit', click: () => handlers.quit() },
  ]);
  tray.setContextMenu(menu);
}

export function destroyTray(): void {
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
}
