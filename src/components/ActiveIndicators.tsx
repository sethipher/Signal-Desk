import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { isSubPaneIndicator } from "@/features/indicators/registry";
import type { Study } from "../model.js";
import { ForecastToolbar } from "@/features/forecast/ForecastToolbar";
import type { ForecastState } from "@/features/forecast/config";
import { IndicatorRow } from "./IndicatorRow.js";

interface Props {
  indicators: Study[];
  onToggle(index: number): void;
  onRemove(index: number): void;
  onOpenSettings(index: number): void;
  kronosForecast?: ForecastState;
  forecastBarsSince?: number;
  forecastVisible: boolean;
  onToggleForecastVisible(): void;
  onOpenForecastSettings(): void;
}

export function ActiveIndicators({
  indicators,
  onToggle,
  onRemove,
  onOpenSettings,
  kronosForecast,
  forecastBarsSince,
  forecastVisible,
  onToggleForecastVisible,
  onOpenForecastSettings
}: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const overlayIndicators = indicators
    .map((study, index) => ({ study, index }))
    .filter(({ study }) => !isSubPaneIndicator(study.kind));
  const forecastReady = kronosForecast?.status === "ready";
  const canCollapse = overlayIndicators.length > 0 || forecastReady;

  if (overlayIndicators.length === 0 && !kronosForecast) return null;

  return (
    <div className="flex flex-col items-start gap-[2px] max-w-full pointer-events-none">
      {kronosForecast && !forecastReady && (
        <ForecastToolbar
          forecast={kronosForecast}
          visible={forecastVisible}
          onToggleVisible={onToggleForecastVisible}
          onOpenSettings={onOpenForecastSettings}
        />
      )}
      {!collapsed && canCollapse && (
        <div className="flex flex-col items-start gap-[2px] max-w-full" aria-label="Active indicators">
          {kronosForecast && forecastReady && (
            <ForecastToolbar
              forecast={kronosForecast}
              barsSince={forecastBarsSince}
              visible={forecastVisible}
              onToggleVisible={onToggleForecastVisible}
              onOpenSettings={onOpenForecastSettings}
            />
          )}
          {overlayIndicators.map(({ study, index }) => (
            <IndicatorRow
              key={`${study.kind}-${index}`}
              study={study}
              index={index}
              onOpenSettings={onOpenSettings}
              onToggle={onToggle}
              onRemove={onRemove}
            />
          ))}
        </div>
      )}
      {/* COLLAPSE ALL INDICATORS BUTTON */}
      {canCollapse && (
        <button
          type="button"
          className="inline-grid place-items-center w-6 min-h-[18px] mt-[2px] p-0 border border-rule rounded-[4px] bg-surface text-muted-foreground pointer-events-auto [transition:background-color_120ms_ease,border-color_120ms_ease,color_120ms_ease] hover:bg-raised hover:border-muted-foreground hover:text-ink"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Show indicators list" : "Hide indicators list"}
          title={collapsed ? "Show indicators list" : "Hide indicators list"}
          onClick={() => setCollapsed(current => !current)}
        >
          {collapsed ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronUp size={12} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
