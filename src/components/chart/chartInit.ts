import { CandlestickSeries, ColorType, CrosshairMode, createChart } from "lightweight-charts";
import type { Time } from "lightweight-charts";
import { cssColor, formatPrice } from "../../model";
import type { Interval } from "../../model";

const axisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
const secondAxisTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" });

export function createPlot(host: HTMLDivElement, interval: () => Interval) {
  const up = cssColor("--up"), down = cssColor("--down"), grid = cssColor("--grid"), rule = cssColor("--rule");
  const chart = createChart(host, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: cssColor("--chart") },
      textColor: cssColor("--muted-foreground"), attributionLogo: false,
      panes: { separatorColor: rule, separatorHoverColor: grid }
    },
    grid: { vertLines: { color: grid }, horzLines: { color: grid } },
    crosshair: { mode: CrosshairMode.Normal },
    rightPriceScale: { borderColor: rule, minimumWidth: 70 },
    timeScale: { borderColor: rule, timeVisible: true, secondsVisible: false, rightOffset: 8, fixLeftEdge: true },
    localization: { priceFormatter: formatPrice, timeFormatter: (time: Time) => typeof time === "number"
      ? (interval() === "1s" ? secondAxisTime : axisTime).format(time * 1000) + " UTC" : String(time) }
  });
  const candles = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
  return { chart, candles };
}
