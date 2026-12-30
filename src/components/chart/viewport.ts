import type { Bar } from "@shared/types";
import type { IChartApi, LogicalRange } from "lightweight-charts";

export function createViewport(chart: IChartApi) {
  const scale = chart.timeScale();
  let ready = false;
  let restore: { from: number; to: number } | undefined;
  let loadOlder: (() => void) | undefined;
  let synchronizing = false;
  const checkHistory = (range: LogicalRange | null) => {
    if (!synchronizing && ready && range && range.from < 90) loadOlder?.();
  };
  scale.subscribeVisibleLogicalRangeChange(checkHistory);

  return {
    begin(replaceDataset: boolean, requestOlder: (() => void) | undefined) {
      synchronizing = true;
      loadOlder = requestOlder;
      if (replaceDataset) ready = false;
    },
    replace(previous: Bar[], next: Bar[]) {
      const range = scale.getVisibleLogicalRange();
      if (!ready || !range) return;
      const shift = next.findIndex(bar => bar.t === previous[0]?.t);
      const following = range.to >= previous.length - 1;
      const delta = following ? next.length - previous.length : Math.max(0, shift);
      restore = { from: range.from + delta, to: range.to + delta };
    },
    finish(historyReady: boolean, count: number, reset: boolean) {
      if (count && ((!ready && historyReady) || reset)) {
        scale.setVisibleLogicalRange({ from: Math.max(0, count - 78), to: count + 7 });
        if (historyReady) ready = true;
      } else if (restore) {
        scale.setVisibleLogicalRange(restore);
      }
      restore = undefined;
      synchronizing = false;
    },
    dispose() { scale.unsubscribeVisibleLogicalRangeChange(checkHistory); }
  };
}
