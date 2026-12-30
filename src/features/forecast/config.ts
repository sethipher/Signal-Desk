import type { ForecastResult } from "@shared/types";

export type ForecastState =
  | { status: "running" }
  | { status: "error"; message: string }
  | { status: "ready"; result: ForecastResult };

export interface ForecastSettings {
  showOverlay: boolean;
  showIndicators: boolean;
  horizon: number;
  contextLength: number;
  sampleCount: number;
  temperature: number;
  topP: number;
  includeForming: boolean;
  deterministic: boolean;
}
export const defaultForecastSettings: ForecastSettings = {
  showOverlay: true,
  showIndicators: true,
  horizon: 5,
  contextLength: 256,
  sampleCount: 4,
  temperature: 1.0,
  topP: 0.9,
  includeForming: true,
  deterministic: true
};
