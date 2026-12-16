import { ipcMain, BrowserWindow } from "electron";
import type { ActionResult, ForecastRequest, ForecastResult } from "../shared/types";
import { pythonBackend } from "./system/python-backend";

const forecastTimeout = 180_000;
let forecastPending = false;

export function registerIpc(): void {
    ipcMain.handle("forecast:run", async (event, request: ForecastRequest): Promise<ActionResult<ForecastResult>> => {
        if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
            return { ok: false, message: "Forecasts are available from the chart window." };
        }
        if (!request || !Array.isArray(request.bars) || request.bars.length < 128 || request.bars.length > 256
            || !Array.isArray(request.futureTimes) || request.futureTimes.length !== 5) {
            return { ok: false, message: "A forecast needs 128 to 256 closed candles and five future timestamps." };
        }
        if (forecastPending) return { ok: false, message: "A forecast is already running. Try again when it finishes." };
        forecastPending = true;
        try {
            await pythonBackend.ensureRunning();
            const data = await pythonBackend.request<ForecastResult>("forecast", request, forecastTimeout);
            return { ok: true, data };
        } catch (error) {
            const message = error instanceof Error ? error.message : "Kronos forecast failed.";
            if (message.startsWith("RPC forecast timed out")) {
                await pythonBackend.stop();
                return { ok: false, message: "Kronos timed out. Run Forecast again to retry." };
            }
            return { ok: false, message };
        } finally {
            forecastPending = false;
        }
    });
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
