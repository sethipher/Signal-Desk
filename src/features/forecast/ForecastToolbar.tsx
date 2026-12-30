import { Eye, EyeOff, Settings } from "lucide-react";
import type { ForecastState } from "./config";
import { ChartLegendAction, ChartLegendRow } from "@/components/ChartLegendRow";

export function ForecastToolbar({
  forecast,
  barsSince = 0,
  visible,
  onToggleVisible,
  onOpenSettings,
}: {
  forecast: ForecastState;
  barsSince?: number;
  visible: boolean;
  onToggleVisible(): void;
  onOpenSettings(): void;
}) {
  if (forecast.status !== "ready") {
    return (
      <div
        className="text-muted-foreground text-[0.813rem] tabular-nums leading-tight pointer-events-auto"
        data-forecast={forecast.status}
        role="status"
      >
        {forecast.status === "running" ? "Running Kronos forecast…" : forecast.message}
      </div>
    );
  }

  const count = forecast.result.bars.length;
  const baseLabel = `Kronos forecast · ${count} ${count === 1 ? "bar" : "bars"}`;
  const label = barsSince > 0
    ? `${baseLabel} (${barsSince} ${barsSince === 1 ? "bar" : "bars"} ago)`
    : baseLabel;

  return (
    <ChartLegendRow
      label={label}
      color="var(--study-2)"
      hidden={!visible}
      role="status"
      dataAttributes={{
        "data-forecast": forecast.status,
        "data-forecast-hidden": !visible,
      }}
      actions={
        <>
          <ChartLegendAction label="Kronos forecast settings" onClick={onOpenSettings}>
            <Settings size={14} aria-hidden="true" />
          </ChartLegendAction>
          <ChartLegendAction
            label={visible ? "Hide forecast" : "Show forecast"}
            pressed={!visible}
            keepVisibleWhenHidden
            onClick={onToggleVisible}
          >
            {visible ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
          </ChartLegendAction>
        </>
      }
    />
  );
}
