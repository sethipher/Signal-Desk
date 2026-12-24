import { useState } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, Settings, X } from "lucide-react";
import engine from "../../engine.js";
import { studyToken } from "../model.js";
import type { Study } from "../model.js";
import { ChartLegendAction, ChartLegendRow } from "./ChartLegendRow.js";
import { ForecastToolbar } from "./ForecastToolbar.js";
import type { ForecastState } from "./ForecastToolbar.js";

interface Props {
  indicators: Study[];
  onToggle(index: number): void;
  onRemove(index: number): void;
  onOpenSettings(): void;
  kronosForecast?: ForecastState;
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
  forecastVisible,
  onToggleForecastVisible,
  onOpenForecastSettings
}: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const forecastReady = kronosForecast?.status === "ready";
  const canCollapse = indicators.length > 0 || forecastReady;

  if (indicators.length === 0 && !kronosForecast) return null;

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
              visible={forecastVisible}
              onToggleVisible={onToggleForecastVisible}
              onOpenSettings={onOpenForecastSettings}
            />
          )}
          {indicators.map((study, index) => {
            const definition = engine.indicators[study.kind];
            if (!definition) return null;
            const title = definition.label ?? definition.name;
            const params = study.params.length > 0 ? ` ${study.params.join(" ")}` : "";
            const label = `${title}${params}`;
            const hidden = Boolean(study.hidden);

            return (
              <ChartLegendRow
                key={`${study.kind}-${index}`}
                label={label}
                color={`var(${studyToken(index)})`}
                hidden={hidden}
                actions={
                  <>
                    <ChartLegendAction
                      label={`Configure ${title}`}
                      onClick={onOpenSettings}
                    >
                      <Settings size={14} aria-hidden="true" />
                    </ChartLegendAction>
                    <ChartLegendAction
                      label={hidden ? `Show ${title}` : `Hide ${title}`}
                      pressed={hidden}
                      keepVisibleWhenHidden
                      onClick={() => onToggle(index)}
                    >
                      {hidden ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                    </ChartLegendAction>
                    <ChartLegendAction
                      label={`Remove ${title}`}
                      onClick={() => onRemove(index)}
                    >
                      <X size={14} aria-hidden="true" />
                    </ChartLegendAction>
                  </>
                }
              />
            );
          })}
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
