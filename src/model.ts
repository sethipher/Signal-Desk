export interface Bar { t: number; o: number; h: number; l: number; c: number; v: number }
export type Interval = "1s" | "1m" | "5m" | "15m" | "1H" | "1D";
export type Source = "market" | "demo" | "csv";
export const supportsSecondInterval = (symbol: string, source: Source) => source === "demo" || (source === "market" && symbol.includes("-"));
export type StudyTab = "indicators" | "strategies";
export type Parameter = [string, number, number, number, number?] | [string, string, Record<string, string>];
export interface StudyDefinition { name: string; params: Parameter[]; label?: string }
export interface Study { kind: string; params: Array<string | number> }
export interface StrategyResult {
  marks: Array<{ i: number; side: number }>;
  total: number; closed: number; wins: number; drawdown: number; open: boolean;
}
export interface Pane {
  symbol: string; interval: Interval; source: Source; csv: Bar[]; indicators: Study[]; strategies: Study[];
}
export interface Anchor { t: number; price: number }
export type Drawing = { kind: "level"; price: number } | { kind: "trend"; start: Anchor; end: Anchor };
export type Tool = "pan" | "trend" | "level";
export type Layout = 1 | 2 | 4;
export type LinkGroup = "A" | "B" | "C" | "D";
export const linkGroups: LinkGroup[] = ["A", "B", "C", "D"];
export interface Workspace {
  version: number; layout: Layout; active: number; tab: StudyTab; panes: Pane[];
  drawings: Record<string, Drawing[]>;
  groups?: Array<LinkGroup | null>;
}

export const storageKey = "signal-desk-v1";
export const drawingKey = (pane: Pane) => pane.source + ":" + pane.symbol;
export const emptyDrawings: Drawing[] = [];
export const formatPrice = (value: number) => value.toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 6 : 2
});
export const studyToken = (index: number) => "--study-" + (index % 5 + 1);
export const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function readWorkspace(raw: string | null, fileMode = false): Workspace {
  try {
    const saved: Workspace = JSON.parse(raw ?? "null");
    if (saved?.panes?.length === 4 && [1, 2, 4].includes(saved.layout)) {
      const btc = saved.panes.slice(0, saved.layout).findIndex(pane => pane.symbol === "BTC-USD" && pane.source !== "csv");
      if (!saved.version && btc >= 0) {
        saved.panes[btc].source = "market";
        saved.active = btc;
      }
      return { ...saved, version: 2, active: Math.max(0, Math.min(saved.layout - 1, saved.active || 0)), drawings: saved.drawings ?? {} };
    }
  } catch {}
  return createWorkspace(fileMode);
}

export function createWorkspace(fileMode = false): Workspace {
  const defaults: Array<[string, Interval, Source]> = [
    ["BTC-USD", "15m", "market"], ["BTC-USD", "1H", "market"], ["SPY", "1D", "demo"], ["ETH-USD", "1H", "market"]
  ];
  return {
    version: 2, layout: 2, active: 0, tab: "indicators", drawings: {},
    panes: defaults.map(([symbol, interval, source], index) => ({
      symbol, interval, source: fileMode ? "demo" : source, csv: [], strategies: [],
      indicators: [{ kind: "ema", params: [index === 1 ? 34 : 20] }, { kind: "volume", params: [] }]
    }))
  };
}
