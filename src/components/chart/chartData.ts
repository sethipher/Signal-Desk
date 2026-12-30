import type { Bar } from "@shared/types";
import type { UTCTimestamp } from "lightweight-charts";

export const utc = (milliseconds: number) => Math.floor(milliseconds / 1000) as UTCTimestamp;
export const candle = (bar: Bar) => ({ time: utc(bar.t), open: bar.o, high: bar.h, low: bar.l, close: bar.c });
