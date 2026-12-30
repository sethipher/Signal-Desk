import { drawingTool } from "@/features/drawings/registry";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Settings, X } from "lucide-react";
import type { Bar } from "@shared/types";
import type { Drawing } from "../../model";
import { assignIndicatorPanes, isIndicatorLegendDisabled } from "@/features/indicators/registry";
import { IndicatorRow } from "../IndicatorRow";
import { ChartHeader } from "./ChartHeader";
import { createChartHost } from "./chartHost";
import type { ChartProps, PanePosition } from "./chartTypes";

export function Chart(props: ChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof createChartHost> | null>(null);
  const [selected, setSelected] = useState<Drawing>();
  const [hover, setHover] = useState<Bar | null>(null);
  const [panePositions, setPanePositions] = useState<PanePosition[]>([]);
  const forecastResult = props.forecast?.status === "ready" ? props.forecast.result : undefined;
  const forecastVisible = props.forecastVisible !== false;

  useLayoutEffect(() => {
    const host = container.current;
    if (!host) return;
    const controller = createChartHost(host, props, () => toolbar.current, {
      hover: setHover, selection: setSelected, panes: setPanePositions
    });
    instance.current = controller;
    return () => {
      instance.current = null;
      controller.dispose();
    };
  }, []);
  useLayoutEffect(() => { instance.current?.sync(props); });
  useLayoutEffect(() => { instance.current?.drawings.requestUpdate(); }, [selected, props.active, props.tool]);

  useLayoutEffect(() => props.market.subscribeForming(() => {
    instance.current?.updateForming(props.market);
  }), [props.market]);
  const forming = useSyncExternalStore(props.market.subscribeForming, props.market.getForming);
  const drawingSettings = selected && drawingTool(selected.kind)?.settings;
  const latestBar = forming ?? props.bars.at(-1);
  const bar = hover ?? latestBar;
  const barTag = !bar
    ? ""
    : forming?.t === bar.t
      ? " (forming)"
      : forecastResult && forecastVisible && forecastResult.bars.includes(bar)
        ? " (forecast)"
        : "";

  const assignedPanes = assignIndicatorPanes(props.indicators);

  return (
  <div className="relative isolate flex flex-1 min-w-0 min-h-0 overflow-hidden">
    {/* THE CHART */}
    <div 
      className="plot flex-1 min-w-0 min-h-0 overflow-hidden" 
      ref={container} 
      tabIndex={0} 
      aria-label={`Candlestick chart for ${props.symbol}`} 
    />
    <ChartHeader
      symbol={props.symbol}
      interval={props.interval}
      active={props.active}
      latest={latestBar}
      bar={bar}
      barTag={barTag}
      live={props.live}
      mode={props.mode}
      feedback={props.feedback}
      indicators={props.indicators}
      onToggleIndicator={props.onToggleIndicator}
      onRemoveIndicator={props.onRemoveIndicator}
      onOpenIndicatorSettings={props.onOpenIndicatorSettings}
      forecast={props.forecast}
      forecastBarsSince={props.forecastBarsSince}
      forecastVisible={forecastVisible}
      forecastDisabledReason={props.forecastDisabledReason}
      onRunForecast={props.onRunForecast}
      onClearForecast={props.onClearForecast}
      onToggleForecastVisible={props.onToggleForecastVisible}
      onOpenForecastSettings={props.onOpenForecastSettings}
    />
    {panePositions.map(({ pane, top }) => {
      const items = assignedPanes.filter(item => item.pane === pane && !isIndicatorLegendDisabled(item.study.kind));
      if (items.length === 0) return null;
      return (
        <div
          key={`pane-legend-${pane}`}
          className="absolute left-3 right-23 z-10 flex flex-col items-start gap-[2px] pointer-events-none"
          style={{ top: top + 6 }}
          aria-label="Sub-pane indicators"
        >
          {items.map(({ study, index }) => (
            <IndicatorRow
              key={`${study.kind}-${index}`}
              study={study}
              index={index}
              onOpenSettings={props.onOpenIndicatorSettings}
              onToggle={props.onToggleIndicator}
              onRemove={props.onRemoveIndicator}
            />
          ))}
        </div>
      );
    })}
      
      {/* Floating drawing toolbar anchored below the selected drawing */}
      {selected && props.active && props.tool === "pan" && (
        <div
          ref={toolbar}
          role="toolbar"
          aria-label="Drawing actions"
          style={{ visibility: "hidden", pointerEvents: "none" }}
          className="absolute top-0 left-0 z-10 inline-flex items-center gap-[2px] px-[4px] py-[2px] border border-rule rounded-[5px] bg-raised shadow-[0_4px_12px_#0006]"
        >
          {/* Settings button */}
          <button
            type="button"
            data-slot="drawing-action"
            disabled={!drawingSettings || !props.onOpenDrawingSettings}
            aria-label="Drawing settings"
            title={drawingSettings ? "Drawing settings" : "Drawing settings (coming soon)"}
            className={
              drawingSettings && props.onOpenDrawingSettings
                ? "inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground cursor-pointer [transition:color_120ms_ease,background-color_120ms_ease,border-color_120ms_ease] hover:text-ink hover:bg-surface hover:border-rule"
                : "inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground opacity-50 cursor-not-allowed"
            }
            onClick={() => {
              if (!drawingSettings || !props.onOpenDrawingSettings) return;
              props.onOpenDrawingSettings(selected);
            }}
          >
            <Settings size={14} aria-hidden="true" />
          </button>
          {/* delete drawing button */}
          <button
            type="button"
            data-slot="drawing-action"
            aria-label="Delete drawing"
            title="Delete drawing (Delete)"
            className="inline-grid place-items-center w-[22px] h-[22px] p-0 border border-transparent rounded-[4px] bg-transparent text-muted-foreground cursor-pointer [transition:color_120ms_ease,background-color_120ms_ease,border-color_120ms_ease] hover:text-ink hover:bg-surface hover:border-rule"
            onClick={() => {
              instance.current?.drawings.cancelDrag();
              props.onDrawingChange(selected);
              instance.current?.drawings.select();
              container.current?.focus({ preventScroll: true });
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {props.historyStatus && 
        <div className="history-status" role="status">
          {props.historyStatus} 
          {props.historyError && 
            <button type="button" onClick={props.loadOlder}>
              Retry history
            </button>
          }
        </div>}
  </div>
  );
}
