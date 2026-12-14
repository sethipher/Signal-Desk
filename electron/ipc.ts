import { ipcMain, BrowserWindow } from "electron";

export function registerIpc(): void {
    ipcMain.on('window:minimize', (e) => {
        BrowserWindow.fromWebContents(e.sender)?.minimize();
    });
    ipcMain.on('window:maximize', (e) => {
        const w = BrowserWindow.fromWebContents(e.sender);
        if (!w) return;
        if (w.isMaximized()) w.unmaximize();
        else w.maximize();
    });
    ipcMain.on('window:close', (e) => {
        BrowserWindow.fromWebContents(e.sender)?.close();
    });
    ipcMain.handle('window:isMaximized', (e) => {
        return BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false;
    });
}

const MAX_LOGS = 5000;
export const logsBuffer: any[] = [];

export function appendLog(entry: any): void {
    logsBuffer.push(entry);
    if (logsBuffer.length > MAX_LOGS) logsBuffer.shift();
    for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send('logs:append', entry);
    }
}