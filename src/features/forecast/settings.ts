import type { SettingsSchema } from "@/components/SettingsModal";
import { defaultForecastSettings } from "./config";
import type { ForecastSettings } from "./config";

export function buildForecastSettings(
  settings: ForecastSettings,
  onApply: (next: ForecastSettings) => void
): SettingsSchema {
  return {
    key: "forecast",
    title: "Kronos Forecast",
    description: "Tune Kronos forecast inputs and chart display.",
    tabs: [
      {
        id: "inputs",
        label: "Inputs",
        presets: [
          {
            id: "conservative",
            label: "Conservative",
            description: "Lower temperature and tighter nucleus sampling across 8 paths.",
            values: { sampleCount: 8, temperature: 0.45, topP: 0.7 },
          },
          {
            id: "balanced",
            label: "Balanced",
            description: "Default Kronos sampling settings.",
            values: { sampleCount: 4, temperature: 1.0, topP: 0.9 },
          },
          {
            id: "exploratory",
            label: "Exploratory",
            description: "Higher temperature and wider spread across 8 paths.",
            values: { sampleCount: 8, temperature: 1.35, topP: 0.95 },
          },
        ],
        fields: [
          {
            key: "horizon",
            kind: "number",
            label: "Forecast bars",
            min: 1,
            max: 24,
            step: 1,
          },
          {
            key: "contextLength",
            kind: "number",
            label: "Context candles",
            min: 128,
            max: 512,
            step: 1,
          },
          {
            key: "sampleCount",
            kind: "number",
            label: "Samples",
            min: 1,
            max: 16,
            step: 1,
          },
          {
            key: "temperature",
            kind: "number",
            label: "Temperature",
            min: 0.1,
            max: 2,
            step: 0.05,
          },
          {
            key: "topP",
            kind: "number",
            label: "Top-p",
            min: 0.1,
            max: 1,
            step: 0.05,
          },
          {
            key: "includeForming",
            kind: "toggle",
            label: "Include forming candle",
            description: "Anchor forecasts on the live in-progress candle when available.",
          },
          {
            key: "deterministic",
            kind: "toggle",
            label: "Deterministic seed",
            description: "Return the same forecast when re-run on identical candles and settings.",
          },
        ],
      },
      {
        id: "style",
        label: "Style",
        fields: [
          {
            key: "showOverlay",
            kind: "toggle",
            label: "Show forecast overlay",
            description: "Shade the forecast horizon, top accent bar, and boundary divider on the chart.",
          },
          {
            key: "showIndicators",
            kind: "toggle",
            label: "Show indicator forecasts",
            description: "Project active line indicators across the forecast horizon with dashed lines.",
          },
        ],
      },
    ],
    values: {
      horizon: settings.horizon,
      contextLength: settings.contextLength,
      sampleCount: settings.sampleCount,
      temperature: settings.temperature,
      topP: settings.topP,
      includeForming: settings.includeForming,
      deterministic: settings.deterministic,
      showOverlay: settings.showOverlay,
      showIndicators: settings.showIndicators,
    },
    defaults: {
      horizon: defaultForecastSettings.horizon,
      contextLength: defaultForecastSettings.contextLength,
      sampleCount: defaultForecastSettings.sampleCount,
      temperature: defaultForecastSettings.temperature,
      topP: defaultForecastSettings.topP,
      includeForming: defaultForecastSettings.includeForming,
      deterministic: defaultForecastSettings.deterministic,
      showOverlay: defaultForecastSettings.showOverlay,
      showIndicators: defaultForecastSettings.showIndicators,
    },
    validate: next => {
      if (!Number.isInteger(Number(next.horizon)) || Number(next.horizon) < 1 || Number(next.horizon) > 24) {
        return "Forecast bars must be a whole number between 1 and 24.";
      }
      if (!Number.isInteger(Number(next.contextLength)) || Number(next.contextLength) < 128 || Number(next.contextLength) > 512) {
        return "Context candles must be a whole number between 128 and 512.";
      }
      if (!Number.isInteger(Number(next.sampleCount)) || Number(next.sampleCount) < 1 || Number(next.sampleCount) > 16) {
        return "Samples must be a whole number between 1 and 16.";
      }
      const temperature = Number(next.temperature);
      if (!Number.isFinite(temperature) || temperature < 0.1 || temperature > 2) {
        return "Temperature must be between 0.1 and 2.";
      }
      const topP = Number(next.topP);
      if (!Number.isFinite(topP) || topP < 0.1 || topP > 1) {
        return "Top-p must be between 0.1 and 1.";
      }
      return undefined;
    },
    onApply: values =>
      onApply({
        horizon: Number(values.horizon),
        contextLength: Number(values.contextLength),
        sampleCount: Number(values.sampleCount),
        temperature: Number(values.temperature),
        topP: Number(values.topP),
        includeForming: Boolean(values.includeForming),
        deterministic: Boolean(values.deterministic),
        showOverlay: Boolean(values.showOverlay),
        showIndicators: Boolean(values.showIndicators),
      }),
  };
}
