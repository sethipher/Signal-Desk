import type { Bar } from "@shared/types";
import type { Study, StudyDefinition } from "@/model";
import type { LineStyle } from "lightweight-charts";

export type IndicatorValues = Array<Array<number | null>>;
export type IndicatorAction = "settings" | "hide" | "remove";

export interface IndicatorDefinition extends StudyDefinition {
  calculate(bars: Bar[], params: Study["params"]): IndicatorValues;
  latest?(bar: Bar): number | null;
  pane?: "separate";
  legend?: "hidden";
  multiLine?: boolean;
  series?: "histogram";
  lineStyles?: LineStyle[];
  pointColor?(bar: Bar, up: string, down: string): string;
  validate?(params: Study["params"]): string | undefined;
}

export function validateFastSlow(params: Study["params"]) {
  if (Number(params[0]) >= Number(params[1])) return "Fast length must be shorter than slow length.";
}
