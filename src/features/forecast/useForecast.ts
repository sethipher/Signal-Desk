import { useEffect, useState, useSyncExternalStore } from "react";
import { intervals, isDemoBarTime } from "@/features/market/bars";
import type { Bar } from "@shared/types";
import type { MarketSession } from "@/features/market/session";
import type { Pane } from "@/model";
import type { ForecastSettings, ForecastState } from "./config";

type DatasetForecast = { market: MarketSession } & ForecastState;

function futureTimes(pane: Pane, anchor: number, count: number) {
  const step = intervals[pane.interval] * 1000;
  const times: number[] = [];
  for (let time = anchor + step; times.length < count; time += step) {
    if (pane.source !== "demo" || isDemoBarTime(pane.symbol, pane.interval, time)) times.push(time);
  }
  return times;
}

export function useForecast(
  pane: Pane,
  market: MarketSession,
  bars: Bar[],
  settings: ForecastSettings
) {
  const [state, setState] = useState<DatasetForecast>();
  const [visible, setVisible] = useState(true);
  function formingContext() {
    const forming = market.getForming();
    if (settings.includeForming && forming && Number.isFinite(forming.t) && forming.t % 1000 === 0
        && forming.t > (bars.at(-1)?.t ?? -Infinity)) return forming;
  }
  const enoughContext = useSyncExternalStore(
    market.subscribeForming, () => bars.length + (formingContext() ? 1 : 0) >= 128
  );
  const current = state?.market === market ? state : undefined;
  const barsSince = current?.status === "ready"
    ? bars.filter(bar => bar.t > current.result.anchorTime).length
    : 0;
  const api = window.signal?.forecast;
  const supported = pane.interval !== "1s"
    && (pane.source === "demo" || (pane.source === "market" && pane.symbol.includes("-")));
  const disabledReason = !api ? "Open Signal Desk in Electron to run forecasts."
    : !supported ? "Forecasts support Demo and live crypto at intervals of one minute or longer."
    : !enoughContext ? "A forecast needs at least 128 candles."
    : undefined;

  useEffect(() => {
    setState(previous => previous?.market === market ? previous : undefined);
    setVisible(true);
  }, [market]);

  async function run() {
    const forming = formingContext();
    const contextBars = forming ? [...bars, forming] : bars;
    const anchor = contextBars.at(-1);
    if (!api || !anchor || disabledReason || current?.status === "running") return;
    const pending = { market, status: "running" } as const;
    setVisible(true);
    setState(pending);
    try {
      const response = await api.run({
        bars: contextBars.slice(-settings.contextLength),
        futureTimes: futureTimes(pane, anchor.t, settings.horizon),
        sampleCount: settings.sampleCount,
        temperature: settings.temperature,
        topP: settings.topP,
        deterministic: settings.deterministic,
      });
      if (!response.ok || !response.data) throw new Error(response.message || "Kronos forecast failed.");
      const result = response.data;
      setState(previous => previous === pending ? { market, status: "ready", result } : previous);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kronos forecast failed.";
      setState(previous => previous === pending ? { market, status: "error", message } : previous);
    }
  }

  return {
    current, barsSince, disabledReason, visible, run,
    clear() { setState(undefined); setVisible(true); },
    toggleVisible() { setVisible(value => !value); }
  };
}
