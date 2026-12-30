import { Eye, EyeOff, Settings, X } from "lucide-react";
import { indicators } from "@/features/indicators/registry";
import { getIndicatorActions, isMultiLineIndicator } from "@/features/indicators/registry";
import { studyToken } from "../model.js";
import type { Study } from "../model.js";
import { ChartLegendAction, ChartLegendRow } from "./ChartLegendRow.js";

interface Props {
  study: Study;
  index: number;
  onOpenSettings(index: number): void;
  onToggle?(index: number): void;
  onRemove(index: number): void;
}

export function IndicatorRow({
  study,
  index,
  onOpenSettings,
  onToggle,
  onRemove,
}: Props) {
  const definition = indicators[study.kind];
  if (!definition) return null;

  const title = definition.label ?? definition.name;
  const hidden = Boolean(study.hidden);
  const actions = getIndicatorActions(study.kind);
  const label = isMultiLineIndicator(study.kind) && study.params.length > 0 ? (
    <>
      {title}
      {study.params.map((value, paramIndex) => {
        const lineHidden = hidden || Boolean(study.hiddenLines?.[paramIndex]);
        return (
          <span
            key={paramIndex}
            className={lineHidden ? "ml-1.5 opacity-45" : "ml-1.5"}
            style={
              lineHidden
                ? undefined
                : { color: study.colors?.[paramIndex] || `var(${studyToken(index + paramIndex)})` }
            }
          >
            {value}
          </span>
        );
      })}
    </>
  ) : (
    `${title}${study.params.length > 0 ? ` ${study.params.join(" ")}` : ""}`
  );

  return (
    <ChartLegendRow
      label={label}
      color={`var(${studyToken(index)})`}
      hidden={hidden}
      actions={
        actions.length > 0 ? (
          <>
            {actions.map(action => {
              if (action === "settings") {
                return (
                  <ChartLegendAction
                    key={action}
                    label={`Configure ${title}`}
                    onClick={() => onOpenSettings(index)}
                  >
                    <Settings size={14} aria-hidden="true" />
                  </ChartLegendAction>
                );
              }
              if (action === "hide" && onToggle) {
                return (
                  <ChartLegendAction
                    key={action}
                    label={hidden ? `Show ${title}` : `Hide ${title}`}
                    pressed={hidden}
                    keepVisibleWhenHidden
                    onClick={() => onToggle(index)}
                  >
                    {hidden ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                  </ChartLegendAction>
                );
              }
              if (action === "remove") {
                return (
                  <ChartLegendAction
                    key={action}
                    label={`Remove ${title}`}
                    onClick={() => onRemove(index)}
                  >
                    <X size={14} aria-hidden="true" />
                  </ChartLegendAction>
                );
              }
              return null;
            })}
          </>
        ) : undefined
      }
    />
  );
}
