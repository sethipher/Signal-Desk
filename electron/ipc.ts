import { app, BrowserWindow, ipcMain, shell } from "electron";
import type { ActionResult, AlpacaCredentialsRequest, AppState, ForecastRequest, ForecastResult, MarketBarsRequest } from "../shared/types";
import { clearAlpacaCredentials, saveAlpacaCredentials } from "./system/credentials-store";
import { clearMarketCache, getMarketBars, getMarketCredentialsStatus, getMarketStatus, getMarketSymbols, getMarketTrades, testAlpacaCredentials } from "./system/market-api";
import { pythonBackend } from "./system/python-backend";
import * as store from './system/settings-store';
import { setStartWithWindows } from "./system/autostart";
import { existsSync } from "node:fs";
import { join } from "node:path";

const forecastTimeout = 180_000;
let forecastPending = false;

const ok = <T>(data?: T, message?: string): ActionResult<T> => ({
  ok: true,
  data,
  message,
});
const err = (message: string): ActionResult => ({ ok: false, message });

function broadcastState(state: AppState): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('state:changed', state);
    }
  }
}

export function registerIpc(): void {
    ipcMain.handle('app:version', () => app.getVersion());
      ipcMain.handle('app:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && /^(https?|mailto):/i.test(url)) {
      await shell.openExternal(url);
    }
  });
  ipcMain.handle('app:showItemInFolder', async (_e, p: string) => {
    shell.showItemInFolder(p);
  });
  ipcMain.handle('app:getUserDataPath', () => app.getPath('userData'));

  ipcMain.handle('state:get', () => store.get());

    ipcMain.handle('state:setDesktopNotifications', (_e, v: boolean) => {
    const next = store.save({ ...store.get(), enableDesktopNotifications: !!v });
    broadcastState(next);
    return ok();
  });
  ipcMain.handle('state:setStartMinimized', (_e, v: boolean) => {
    const next = store.save({ ...store.get(), startMinimized: !!v });
    broadcastState(next);
    return ok();
  });
  ipcMain.handle('state:setStartWithWindows', (_e, v: boolean) => {
    setStartWithWindows(!!v);
    const next = store.save({ ...store.get(), startWithWindows: !!v });
    broadcastState(next);
    return ok();
  });
  ipcMain.handle('state:acceptDisclaimer', () => {
    const next = store.save({ ...store.get(), acceptedDisclaimer: true });
    broadcastState(next);
    return ok();
  });

    ipcMain.handle('backend:info', () => pythonBackend.info());

    ipcMain.handle('market:status', (event) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market data is available from the chart window.");
      }
      return getMarketStatus();
    });
    ipcMain.handle('market:bars', async (event, request: MarketBarsRequest) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market data is available from the chart window.");
      }
      return getMarketBars(request);
    });
    ipcMain.handle('market:trades', async (event, symbol: string) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market data is available from the chart window.");
      }
      return getMarketTrades(symbol);
    });
    ipcMain.handle('market:symbols', async (event, force?: boolean) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market data is available from the chart window.");
      }
      return getMarketSymbols(Boolean(force));
    });
    ipcMain.handle('market:credentials', (event) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market credentials are available from the chart window.");
      }
      return getMarketCredentialsStatus();
    });
    ipcMain.handle('market:saveCredentials', async (event, request: AlpacaCredentialsRequest) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market credentials are available from the chart window.");
      }
      const keyId = typeof request?.keyId === "string" ? request.keyId.trim() : "";
      const secretKey = typeof request?.secretKey === "string" ? request.secretKey.trim() : "";
      if (!keyId || !secretKey || keyId.length > 256 || secretKey.length > 256) {
        return err("Enter a valid Alpaca Key ID and Secret Key.");
      }
      try {
        const status = await saveAlpacaCredentials(keyId, secretKey);
        clearMarketCache();
        return ok(status, "Alpaca API keys saved securely.");
      } catch (error) {
        return err(error instanceof Error ? error.message : "Could not save Alpaca API keys.");
      }
    });
    ipcMain.handle('market:clearCredentials', async (event) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market credentials are available from the chart window.");
      }
      try {
        const status = await clearAlpacaCredentials();
        clearMarketCache();
        return ok(status, "Saved Alpaca API keys removed.");
      } catch (error) {
        return err(error instanceof Error ? error.message : "Could not remove saved API keys.");
      }
    });
    ipcMain.handle('market:testCredentials', async (event, request?: AlpacaCredentialsRequest) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
        return err("Market credentials are available from the chart window.");
      }
      if (request !== undefined) {
        const keyId = typeof request?.keyId === "string" ? request.keyId.trim() : "";
        const secretKey = typeof request?.secretKey === "string" ? request.secretKey.trim() : "";
        if (!keyId || !secretKey || keyId.length > 256 || secretKey.length > 256) {
          return err("Enter a valid Alpaca Key ID and Secret Key.");
        }
        return testAlpacaCredentials({ keyId, secretKey });
      }
      return testAlpacaCredentials();
    });

    ipcMain.handle("forecast:run", async (event, request: ForecastRequest): Promise<ActionResult<ForecastResult>> => {
        if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
            return { ok: false, message: "Forecasts are available from the chart window." };
        }
        if (!request || !Array.isArray(request.bars) || request.bars.length < 128 || request.bars.length > 512
            || !Array.isArray(request.futureTimes) || request.futureTimes.length < 1 || request.futureTimes.length > 24) {
            return { ok: false, message: "A forecast needs 128 to 512 candles and 1 to 24 future timestamps." };
        }
        if (request.sampleCount !== undefined && (!Number.isInteger(request.sampleCount) || request.sampleCount < 1 || request.sampleCount > 16)) {
            return { ok: false, message: "Sample count must be a whole number between 1 and 16." };
        }
        if (request.temperature !== undefined && (typeof request.temperature !== "number" || !Number.isFinite(request.temperature) || request.temperature < 0.1 || request.temperature > 2)) {
            return { ok: false, message: "Temperature must be between 0.1 and 2." };
        }
        if (request.topP !== undefined && (typeof request.topP !== "number" || !Number.isFinite(request.topP) || request.topP < 0.1 || request.topP > 1)) {
            return { ok: false, message: "Top-p must be between 0.1 and 1." };
        }
        if (request.deterministic !== undefined && typeof request.deterministic !== "boolean") {
            return { ok: false, message: "Deterministic seed must be true or false." };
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

      ipcMain.handle('logs:tail', async (_e, _limit?: number) => {
    return logsBuffer.slice(-1 * (_limit || 500));
  });
  ipcMain.handle('logs:clear', () => {
    logsBuffer.length = 0;
    return ok();
  });
  ipcMain.handle('logs:openFolder', async () => {
    const p = join(app.getPath('userData'), 'logs');
    if (existsSync(p)) shell.openPath(p);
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
