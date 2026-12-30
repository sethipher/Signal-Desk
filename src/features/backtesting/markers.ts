import { createSeriesMarkers } from "lightweight-charts";
import type { SeriesMarker, Time } from "lightweight-charts";
import type { Bar } from "@shared/types";
import { cssColor, studyToken } from "@/model";
import type { StrategyResult } from "./simulation";
import type { CandleSeries } from "@/components/chart/chartTypes";
import { utc } from "@/components/chart/chartData";

export function createMarkersController(candles: CandleSeries) {
  const markerLayer = createSeriesMarkers(candles, []);
  return {
    update(bars: Bar[], tests: StrategyResult[]) {
      const markers: SeriesMarker<Time>[] = [];
      tests.forEach((result, i) => {
        const color = cssColor(studyToken(i + 2));
        for (const mark of result.marks) {
          const bar = bars[mark.i];
          if (bar) markers.push({ time: utc(bar.t), position: mark.side > 0 ? "belowBar" : "aboveBar", color, shape: mark.side > 0 ? "arrowUp" : "arrowDown" });
        }
      });
      markerLayer.setMarkers(markers.sort((a, b) => Number(a.time) - Number(b.time)));
    },
    dispose: () => markerLayer.detach()
  };
}
