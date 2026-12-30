import type { Bar } from "@shared/types";
import { formatPrice } from "../../model.js";
import type { Interval, Study } from "../../model.js";
import { ActiveIndicators } from "../ActiveIndicators.js";
import type { ForecastState } from "@/features/forecast/config";

const priceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const secondPriceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const quantity = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

interface ChartHeaderProps {
  symbol: string;
  interval: Interval;
  active: boolean;
  latest?: Bar;
  bar?: Bar;
  barTag: string;
  live: boolean;
  mode: string;
  feedback?: string;
  indicators: Study[];
  onToggleIndicator(index: number): void;
  onRemoveIndicator(index: number): void;
  onOpenIndicatorSettings(index: number): void;
  forecast?: ForecastState;
  forecastBarsSince?: number;
  forecastVisible: boolean;
  forecastDisabledReason?: string;
  onRunForecast(): void;
  onClearForecast(): void;
  onToggleForecastVisible(): void;
  onOpenForecastSettings(): void;
}

/* Chart overlay: top bar (symbol, price, readout, actions) with forecast & indicator rows stacked underneath */
export function ChartHeader({
  symbol,
  interval,
  active,
  latest,
  bar,
  barTag,
  live,
  mode,
  feedback,
  indicators,
  onToggleIndicator,
  onRemoveIndicator,
  onOpenIndicatorSettings,
  forecast,
  forecastBarsSince,
  forecastVisible,
  forecastDisabledReason,
  onRunForecast,
  onClearForecast,
  onToggleForecastVisible,
  onOpenForecastSettings
}: ChartHeaderProps) {
  return (
    <div className="absolute top-2 left-3 right-23 z-10 flex flex-col items-start gap-1 pointer-events-none">
      <div className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3>{symbol}</h3>
        {latest && <strong>{formatPrice(latest.c)}</strong>}
        {bar && (
          <div className="text-muted-foreground text-[.813rem] leading-[1.2] font-numbers">
            {(interval === "1s" ? secondPriceDate : priceDate).format(bar.t)} UTC{barTag} | O {formatPrice(bar.o)} H {formatPrice(bar.h)} L {formatPrice(bar.l)} C {formatPrice(bar.c)} V {quantity.format(bar.v)}
          </div>
        )}
        {/* <span className="market-state ml-auto" data-live={live}>
          {mode}
        </span> */}
        {active && (
          forecast?.status === "ready" ? (
            <div className="pointer-events-auto ml-auto flex items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(forecastDisabledReason)}
                title={forecastDisabledReason ?? "Run a new forecast from the latest candle"}
                onClick={onRunForecast}
              >
                Re-run
              </button>
              <button type="button" onClick={onClearForecast}>
                Clear forecast
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="pointer-events-auto ml-auto"
              disabled={Boolean(forecastDisabledReason) || forecast?.status === "running"}
              title={forecastDisabledReason}
              onClick={onRunForecast}
            >
              Forecast
            </button>
          )
        )}
      </div>

      <div className="flex flex-col items-start gap-0.5 max-w-full">
        <ActiveIndicators
          indicators={indicators}
          onToggle={onToggleIndicator}
          onRemove={onRemoveIndicator}
          onOpenSettings={onOpenIndicatorSettings}
          kronosForecast={forecast}
          forecastBarsSince={forecastBarsSince}
          forecastVisible={forecastVisible}
          onToggleForecastVisible={onToggleForecastVisible}
          onOpenForecastSettings={onOpenForecastSettings}
        />
      </div>

      {feedback && (
        <div className="text-muted-foreground text-[.813rem] tabular-nums pointer-events-auto" role="status">
          {feedback}
        </div>
      )}
    </div>
  );
}
