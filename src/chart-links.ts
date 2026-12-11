import { supportsSecondInterval } from "./model.ts";
import type { Bar, Interval, LinkGroup, Pane, Workspace } from "./model.ts";

export type LinkChannel = "symbol" | "interval" | "crosshair" | "range";
export type LinkChannels = Record<LinkChannel, boolean>;
export const defaultLinkChannels: LinkChannels = { symbol: true, interval: false, crosshair: false, range: false };
export const linkSettingsKey = "signal-desk-link-settings-v1";
export type LinkSettings = Partial<Record<LinkGroup, LinkChannels>>;
export interface DateRange { from: number; to: number }
export type ChartLinkSignal = { channel: "crosshair"; time: number | null } | { channel: "range"; range: DateRange };
export type LinkActivity = ChartLinkSignal & { group: LinkGroup; workspace: string; pane: number };

export function readLinkSettings(raw: string | null): LinkSettings {
  try { return JSON.parse(raw ?? "null") ?? {}; }
  catch { return {}; }
}

export type LinkedEdit = { symbol?: string; interval?: Interval };

export function updateChart(pane: Pane, patch: Partial<Pane>): Pane {
  const next = { ...pane, ...patch };
  if (next.interval === "1s" && next.source === "market" && !supportsSecondInterval(next.symbol, next.source)) next.interval = "1m";
  return next;
}

export function applyLinkedEdit(pane: Pane, edit: LinkedEdit): Pane {
  const symbol = edit.symbol ?? pane.symbol;
  // A CSV belongs to its original ticker and has a fixed candle interval.
  const source = pane.source === "csv" && symbol !== pane.symbol ? "demo" : pane.source;
  const interval = source === "csv" || (edit.interval === "1s" && !supportsSecondInterval(symbol, source))
    ? pane.interval : edit.interval ?? pane.interval;
  return symbol === pane.symbol && source === pane.source && interval === pane.interval
    ? pane : updateChart(pane, { symbol, source, interval });
}

export function applyGroupEdit(state: Workspace, group: LinkGroup | null, edit: LinkedEdit, channels: LinkChannels, leader?: number): Workspace {
  const shared = { symbol: channels.symbol ? edit.symbol : undefined, interval: channels.interval ? edit.interval : undefined };
  const panes = state.panes.map((pane, index) => {
    if (index === leader) return applyLinkedEdit(pane, edit);
    return group && state.groups?.[index] === group ? applyLinkedEdit(pane, shared) : pane;
  });
  return panes.some((pane, index) => pane !== state.panes[index]) ? { ...state, panes } : state;
}

export function candleAtTime(bars: Bar[], seconds: number, stepSeconds: number): Bar | undefined {
  const time = seconds * 1000;
  let low = 0, high = bars.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (bars[middle].t <= time) low = middle + 1;
    else high = middle;
  }
  const bar = bars[low - 1];
  return bar && time < bar.t + stepSeconds * 1000 ? bar : undefined;
}

export function intersectDateRange(range: DateRange, bars: Bar[]): DateRange | undefined {
  if (bars.length < 2) return;
  const from = Math.max(range.from, Math.floor(bars[0].t / 1000));
  const to = Math.min(range.to, Math.floor(bars[bars.length - 1].t / 1000));
  return from < to ? { from, to } : undefined;
}
