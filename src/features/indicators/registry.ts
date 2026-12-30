import type { Bar } from "@shared/types";
import type { Study } from "@/model";
import type { IndicatorAction, IndicatorDefinition } from "./types";
import { simpleMovingAverage, exponentialMovingAverage } from "./movingAverages";
import { bollinger } from "./bollinger";
import { relativeStrength } from "./rsi";
import { macd } from "./macd";
import { volume } from "./volume";

export const indicators: Readonly<Record<string, IndicatorDefinition | undefined>> = {
  sma: simpleMovingAverage,
  ema: exponentialMovingAverage,
  boll: bollinger,
  rsi: relativeStrength,
  macd,
  volume,
};

export const calculateIndicator = (bars: Bar[], study: Study) =>
  indicators[study.kind]?.calculate(bars, study.params) ?? [];

export const isSubPaneIndicator = (kind: string) => indicators[kind]?.pane === "separate";
export const isIndicatorLegendDisabled = (kind: string) => indicators[kind]?.legend === "hidden";
export const isMultiLineIndicator = (kind: string) => indicators[kind]?.multiLine === true;

export function getIndicatorActions(kind: string): readonly IndicatorAction[] {
  if (isIndicatorLegendDisabled(kind)) return [];
  return isSubPaneIndicator(kind) ? ["settings", "remove"] : ["settings", "hide", "remove"];
}

export function assignIndicatorPanes(indicators: Study[]) {
  const panes = new Map<string, number>();
  return indicators.map((study, index) => {
    let pane = 0;
    if (isSubPaneIndicator(study.kind)) {
      if (!panes.has(study.kind)) panes.set(study.kind, panes.size + 1);
      pane = panes.get(study.kind)!;
    }
    return { study, index, pane };
  });
}
