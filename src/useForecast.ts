import { useEffect, useState } from "react";
import engine from "../engine.js";
import type { ForecastResult } from "../shared/types";
import type { Bar, Pane } from "./model";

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

export function useForecast(pane: Pane, dataset: string, bars: Bar[]) {
  const [state, setState] = useState<ForecastState>();
  const last = bars.at(-1);
  const key = JSON.stringify([dataset, last]);
  const current = state?.key === key ? state : undefined;
  const api = window.signal?.forecast;
  const supported = pane.interval !== "1s"
    && (pane.source === "demo" || (pane.source === "market" && pane.symbol.includes("-")));
  const disabledReason = !api ? "Open Signal Desk in Electron to run forecasts."
    : !supported ? "Forecasts support Demo and live crypto at intervals of one minute or longer."
    : bars.length < 128 ? "A forecast needs at least 128 closed candles."
    : undefined;

  useEffect(() => {
    setState(previous => previous?.key === key ? previous : undefined);
  }, [key]);

  async function run() {
    if (!api || !last || disabledReason || current?.status === "running") return;
    const pending = { key, status: "running" } as const;
    setState(pending);
    try {
      const response = await api.run({ bars: bars.slice(-256), futureTimes: futureTimes(pane, last.t) });
      if (!response.ok || !response.data) throw new Error(response.message || "Kronos forecast failed.");
      const result = response.data;
      setState(previous => previous === pending ? { key, status: "ready", result } : previous);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kronos forecast failed.";
      setState(previous => previous === pending ? { key, status: "error", message } : previous);
    }
  }

  return { current, disabledReason, run, clear: () => setState(undefined) };
}
