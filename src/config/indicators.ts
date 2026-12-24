export type IndicatorAction = "settings" | "hide" | "remove";

export interface IndicatorMeta {
  subPane?: boolean;
  disabled?: boolean;
  multiLine?: boolean;
  actions?: IndicatorAction[];
}

export const indicatorMeta: Record<string, IndicatorMeta> = {
  sma: { multiLine: true },
  ema: { multiLine: true },
  volume: { subPane: true, disabled: true, actions: [] },
  rsi: { subPane: true, actions: ["settings", "remove"] },
  macd: { subPane: true, actions: ["settings", "remove"] },
};

const defaultMainPaneActions: readonly IndicatorAction[] = ["settings", "hide", "remove"];
const defaultSubPaneActions: readonly IndicatorAction[] = ["settings", "remove"];

export const isSubPaneIndicator = (kind: string) => Boolean(indicatorMeta[kind]?.subPane);
export const isIndicatorLegendDisabled = (kind: string) => Boolean(indicatorMeta[kind]?.disabled);
export const isMultiLineIndicator = (kind: string) => Boolean(indicatorMeta[kind]?.multiLine);

export const getIndicatorActions = (kind: string): readonly IndicatorAction[] => {
  const meta = indicatorMeta[kind];
  if (meta?.actions) return meta.actions;
  return meta?.subPane ? defaultSubPaneActions : defaultMainPaneActions;
};
