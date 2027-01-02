export interface Profile {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
//   config: TraderConfig;
  builtin?: boolean;
}

export interface AppState {
//   config: TraderConfig;
  activeProfileId: string | null;
  customProfiles: Profile[];
  startMinimized: boolean;
  startWithWindows: boolean;
  enableDesktopNotifications: boolean;
  acceptedDisclaimer: boolean;
  windowBounds: { x: number; y: number; width: number; height: number } | null;
}

export type BackendStatus =
  | "stopped"
  | "starting"
  | "running"
  | "restarting"
  | "crashed";

export interface BackendInfo {
  status: BackendStatus;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
  pythonOk: boolean;
}

export interface LogEntry {
  ts: string;
  level: "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";
  // Python logger name (e.g. "watcher", "trader"); Electron also emits
  // "main" and "backend" for its own diagnostics.
  source: string;
  msg: string;
}

export interface ActionResult<T = void> {
  ok: boolean;
  message?: string;
  data?: T;
}


//#region forcast

export interface Bar { 
  t: number; 
  o: number; 
  h: number; 
  l: number; 
  c: number; 
  v: number;
}

export interface ForecastRequest {
  bars: Bar[];
  futureTimes: number[];
  sampleCount?: number;
  temperature?: number;
  topP?: number;
  deterministic?: boolean;
}

export interface ForecastResult {
  anchorTime: number;
  bars: Bar[];
}

export interface MarketStatus {
  stockConfigured: boolean;
}

export interface AlpacaCredentialsRequest {
  keyId: string;
  secretKey: string;
}

export interface MarketCredentialsStatus {
  stockConfigured: boolean;
  stockSource: "settings" | "env" | "none";
  keyHint: string | null;
  encryptionAvailable: boolean;
}

export interface MarketBarsRequest {
  symbol: string;
  interval: string;
  recent?: boolean;
  before?: number;
}

export interface MarketBarsResponse {
  bars: Bar[];
  before?: number | null;
}

export interface MarketTrade {
  trade_id?: number;
  time?: string;
  price?: string;
  size?: string;
}

export interface MarketTradesResponse {
  trades: MarketTrade[];
}

export interface MarketSymbol {
  symbol: string;
  base: string;
  quote: string;
  displayName: string;
  quoteIncrement?: number;
  source: "coinbase";
}

export interface MarketSymbolsResponse {
  symbols: MarketSymbol[];
  updatedAt: number;
}


//#endregion


export interface SignalDeskApi {
  forecast: {
    run: (request: ForecastRequest) => Promise<ActionResult<ForecastResult>>;
  };
  market: {
    status: () => Promise<ActionResult<MarketStatus>>;
    bars: (request: MarketBarsRequest) => Promise<ActionResult<MarketBarsResponse>>;
    trades: (symbol: string) => Promise<ActionResult<MarketTradesResponse>>;
    symbols: (force?: boolean) => Promise<ActionResult<MarketSymbolsResponse>>;
    credentials: () => Promise<ActionResult<MarketCredentialsStatus>>;
    saveCredentials: (request: AlpacaCredentialsRequest) => Promise<ActionResult<MarketCredentialsStatus>>;
    clearCredentials: () => Promise<ActionResult<MarketCredentialsStatus>>;
    testCredentials: (request?: AlpacaCredentialsRequest) => Promise<ActionResult>;
  };
  app: {
    version: () => Promise<string>;
    openExternal: (url: string) => Promise<void>;
    showItemInFolder: (filePath: string) => Promise<void>;
    getUserDataPath: () => Promise<string>;
    factoryReset: () => Promise<
      ActionResult<{ deleted: Record<string, number> }>
    >;
    onDataReset: (cb: (payload: unknown) => void) => () => void;
  };
  state: {
    get: () => Promise<AppState>;
    onChange: (cb: (state: AppState) => void) => () => void;
    setStartMinimized: (v: boolean) => Promise<ActionResult>;
    setDesktopNotifications: (v: boolean) => Promise<ActionResult>;
    setStartWithWindows: (v: boolean) => Promise<ActionResult>;
    acceptDisclaimer: () => Promise<ActionResult>;
  };
  backend: {
    info: () => Promise<BackendInfo>;
    start: () => Promise<ActionResult>;
    stop: () => Promise<ActionResult>;
    restart: () => Promise<ActionResult>;
    onInfo: (callback: (info: BackendInfo) => void) => () => void;
    runOnce: (
      action:
        | "syncMarkets"
        | "pollOrders"
        | "resolveAll"
        | "reconcilePositions"
        | "recomputePnl"
        | "reconcileFills"
        | "auditPnl",
    ) => Promise<ActionResult<{ summary: string }>>;
  };
  logs: {
    tail: (limit?: number) => Promise<LogEntry[]>;
    onAppend: (cb: (entry: LogEntry) => void) => () => void;
    clear: () => Promise<ActionResult>;
    openFolder: () => Promise<void>;
  };
  window: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
    onMaximizeChange: (cb: (max: boolean) => void) => () => void;
  };
}  

/** Handlers the system-tray menu calls back into (electron/system/tray.ts). */
export interface TrayHandlers {
  openWindow: () => void;
  quit: () => void;
}

declare global {
  interface Window {
    signal: SignalDeskApi;
  }
}
