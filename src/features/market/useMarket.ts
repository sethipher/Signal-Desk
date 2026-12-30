import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Pane } from "@/model";
import { createMarketSession } from "./session";

export function useMarket(pane: Pane, refresh: number) {
  const { symbol, interval, source, csv } = pane;
  const session = useMemo(
    () => createMarketSession({ symbol, interval, source, csv }),
    [symbol, interval, source, csv, refresh]
  );
  useEffect(() => session.start(), [session]);
  const data = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return { session, data };
}
