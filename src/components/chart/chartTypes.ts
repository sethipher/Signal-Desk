import type { StrategyResult } from "@/features/backtesting/simulation";
import type { MarketSession } from "@/features/market/session";
import type { Bar } from "@shared/types";
import type { Anchor, Drawing, Interval, Layout, Study, Tool } from "../../model";
import type { ForecastState } from "@/features/forecast/config";
import type { ISeriesApi } from "lightweight-charts";

export type CandleSeries = ISeriesApi<"Candlestick">;
export interface PanePosition { pane: number; top: number }
export interface ChartProps {
  symbol: string;
  interval: Interval;
  bars: Bar[];
  market: MarketSession;
  historyReady: boolean;
  indicators: Study[];
  tests: StrategyResult[];
  reset: number;
  tool: Tool;
  active: boolean;
  layout: Layout;
  drawings: Drawing[];
  onPlaceDrawing: (drawing: Drawing) => void;
  onDrawingHint: (hint?: string) => void;
  onCursorAnchor?: (anchor: Anchor | null) => void;
  onDrawingChange: (drawing: Drawing, replacement?: Drawing) => void;
  onOpenDrawingSettings?: (drawing: Drawing) => void;
  loadOlder?: () => void;
  historyStatus?: string;
  historyError?: boolean;
  live: boolean;
  mode: string;
  feedback?: string;
  onToggleIndicator: (indicatorIndex: number) => void;
  onRemoveIndicator: (indicatorIndex: number) => void;
  onOpenIndicatorSettings: (indicatorIndex: number) => void;
  forecast?: ForecastState;
  forecastBarsSince?: number;
  forecastVisible?: boolean;
  forecastDisabledReason?: string;
  showForecastOverlay?: boolean;
  showForecastIndicators?: boolean;
  onRunForecast: () => void;
  onClearForecast: () => void;
  onToggleForecastVisible: () => void;
  onOpenForecastSettings: () => void;
}
