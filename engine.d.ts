import type { Bar, Interval, Study, StudyDefinition, StrategyResult, Parameter } from "./src/model";

declare const engine: {
  intervals: Record<Interval, number>;
  indicators: Record<string, StudyDefinition>;
  strategies: Record<string, StudyDefinition>;
  fee: Parameter;
  series(bars: Bar[], study: Study): Array<Array<number | null>>;
  backtest(bars: Bar[], study: Study): StrategyResult;
  demo(symbol: string, interval: Interval, before?: Bar): Bar[];
  isDemoBarTime(symbol: string, interval: Interval, time: number): boolean;
  normalize(bars: Bar[]): Bar[];
  parseCsv(text: string): Bar[];
};
export default engine;
