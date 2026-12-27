import { useEffect, useState } from "react";
import engine from "../engine.js";
import type { Bar, ForecastResult } from "@shared/types";
import type { Pane } from "./model";

type ForecastState = { key: string } & (
  { status: "running" }
  | { status: "ready"; result: ForecastResult }
  | { status: "error"; message: string }
);

function futureTimes(pane: Pane, anchor: number) {
  const step = engine.intervals[pane.interval] * 1000;
  const times: number[] = [];
  for (let time = anchor + step; times.length < 5; time += step) {
    if (pane.source !== "demo" || engine.isDemoBarTime(pane.symbol, pane.interval, time)) times.push(time);
  }
  return times;
}

export function useForecast(pane: Pane, dataset: string, bars: Bar[], forming: Bar | null = null) {
  const [state, setState] = useState<ForecastState>();
  const lastClosed = bars.at(-1);
  const hasForming = Boolean(
    forming
      && Number.isFinite(forming.t)
      && forming.t % 1000 === 0
      && (!lastClosed || forming.t > lastClosed.t)
  );
  const contextBars = hasForming && forming ? [...bars, forming] : bars;
  const anchor = contextBars.at(-1);
  const current = state?.key === dataset ? state : undefined;
  const barsSince = current?.status === "ready"
    ? bars.filter(bar => bar.t > current.result.anchorTime).length
    : 0;
  const api = window.signal?.forecast;
  const supported = pane.interval !== "1s"
    && (pane.source === "demo" || (pane.source === "market" && pane.symbol.includes("-")));
  const disabledReason = !api ? "Open Signal Desk in Electron to run forecasts."
    : !supported ? "Forecasts support Demo and live crypto at intervals of one minute or longer."
    : contextBars.length < 128 ? "A forecast needs at least 128 candles."
    : undefined;

  useEffect(() => {
    setState(previous => previous?.key === dataset ? previous : undefined);
  }, [dataset]);

  async function run() {
    if (!api || !anchor || disabledReason || current?.status === "running") return;
    const pending = { key: dataset, status: "running" } as const;
    setState(pending);
    try {
      const response = await api.run({ bars: contextBars.slice(-256), futureTimes: futureTimes(pane, anchor.t) });
      if (!response.ok || !response.data) throw new Error(response.message || "Kronos forecast failed.");
      const result = response.data;
      setState(previous => previous === pending ? { key: dataset, status: "ready", result } : previous);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kronos forecast failed.";
      setState(previous => previous === pending ? { key: dataset, status: "error", message } : previous);
    }
  }

  return { current, barsSince, disabledReason, run, clear: () => setState(undefined) };
}
