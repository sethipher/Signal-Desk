import { Bar } from "@shared/types";
export type Interval = "1s" | "1m" | "5m" | "15m" | "1H" | "1D";
export type Source = "market" | "demo" | "csv";
export const supportsSecondInterval = (symbol: string, source: Source) => source === "demo" || (source === "market" && symbol.includes("-"));
export type StudyTab = "indicators" | "strategies";
export type Parameter = [string, number, number, number, number?] | [string, string, Record<string, string>];
export interface StudyDefinition { name: string; params: Parameter[]; label?: string }
export type LineThickness = 1 | 2 | 3 | 4;
export interface Study { 
  kind: string; 
  params: Array<string | number>;
  colors?: string[];
  widths?: LineThickness[];
  hiddenLines?: boolean[];
  hidden?: boolean;
}
export interface StrategyResult {
  marks: Array<{ i: number; side: number }>;
  total: number; 
  closed: number; 
  wins: number; 
  drawdown: number; 
  open: boolean;
}
export interface Pane {
  symbol: string; 
  interval: Interval; 
  source: Source; 
  csv: Bar[]; 
  indicators: Study[]; 
  strategies: Study[];
}
export interface Anchor { t: number; price: number }
export type Drawing = { kind: "level"; price: number; color?: string; width?: LineThickness } | { kind: "trend"; start: Anchor; end: Anchor };
export type Tool = "pan" | "trend" | "level";
export type Layout = 1 | 2 | 4;
export interface ForecastSettings {
  showOverlay: boolean;
  showIndicators: boolean;
  horizon: number;
  contextLength: number;
  sampleCount: number;
  temperature: number;
  topP: number;
  includeForming: boolean;
  deterministic: boolean;
}
export const defaultForecastSettings: ForecastSettings = {
  showOverlay: true,
  showIndicators: true,
  horizon: 5,
  contextLength: 256,
  sampleCount: 4,
  temperature: 1.0,
  topP: 0.9,
  includeForming: true,
  deterministic: true
};
export interface Workspace {
  version: number; 
  layout: Layout; 
  active: number; 
  tab: StudyTab; 
  panes: Pane[];
  drawings: Record<string, Drawing[]>;
  forecast: ForecastSettings;
}

export const storageKey = "signal-desk-v1";
export const drawingKey = (pane: Pane) => pane.source + ":" + pane.symbol;
export const emptyDrawings: Drawing[] = [];
export const formatPrice = (value: number) => value.toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 6 : 2
});
export const studyToken = (index: number) => "--study-" + (index % 5 + 1);
export const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function loadWorkspace(): Workspace {
  
  try {
    const saved: Workspace = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved?.panes?.length === 4 && [1, 2, 4].includes(saved.layout)) {
      const btc = saved.panes.slice(0, saved.layout).findIndex(pane => pane.symbol === "BTC-USD" && pane.source !== "csv");
      if (!saved.version && btc >= 0) {
        saved.panes[btc].source = "market";
        saved.active = btc;
      }
      
      return { 
        ...saved, 
        version: 2, 
        active: Math.max(0, Math.min(saved.layout - 1, saved.active || 0)), 
        drawings: saved.drawings ?? {},
        forecast: { ...defaultForecastSettings, ...saved.forecast }
      };
    }
  } catch { }

  const defaults: Array<[string, Interval, Source]> = [
    ["BTC-USD", "15m", "market"], 
    ["BTC-USD", "1H", "market"], 
    ["SPY", "1D", "demo"], 
    ["ETH-USD", "1H", "market"]
  ];
  
  return {
    version: 2, 
    layout: 2, 
    active: 0, 
    tab: "indicators", 
    drawings: {},
    forecast: { ...defaultForecastSettings },
    panes: defaults.map(([symbol, interval, source], index) => ({
      symbol, 
      interval, 
      source: location.protocol === "file:" ? "demo" : source, 
      csv: [], 
      strategies: [],
      indicators: [
        { kind: "ema", params: [index === 1 ? 34 : 20] }, 
        { kind: "volume", params: [] }
      ]
    }))
  };
}
