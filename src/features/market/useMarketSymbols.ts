import { useCallback, useEffect, useState } from "react";
import type { MarketSymbol } from "@shared/types";

const fallbackSymbols: MarketSymbol[] = [
  { symbol: "BTC-USD", base: "BTC", quote: "USD", displayName: "BTC/USD", source: "coinbase" },
  { symbol: "ETH-USD", base: "ETH", quote: "USD", displayName: "ETH/USD", source: "coinbase" },
  { symbol: "SOL-USD", base: "SOL", quote: "USD", displayName: "SOL/USD", source: "coinbase" },
  { symbol: "XRP-USD", base: "XRP", quote: "USD", displayName: "XRP/USD", source: "coinbase" },
  { symbol: "DOGE-USD", base: "DOGE", quote: "USD", displayName: "DOGE/USD", source: "coinbase" },
  { symbol: "ADA-USD", base: "ADA", quote: "USD", displayName: "ADA/USD", source: "coinbase" },
  { symbol: "AVAX-USD", base: "AVAX", quote: "USD", displayName: "AVAX/USD", source: "coinbase" },
  { symbol: "LINK-USD", base: "LINK", quote: "USD", displayName: "LINK/USD", source: "coinbase" },
];

let cachedSymbols: MarketSymbol[] | null = null;
let cachedUpdatedAt: number | null = null;
let inflight: Promise<MarketSymbol[]> | null = null;

async function fetchSymbols(force: boolean): Promise<{ symbols: MarketSymbol[]; updatedAt: number | null }> {
  const api = window.signal?.market?.symbols;
  if (!api) {
    throw new Error("Open Signal Desk in Electron to load live Coinbase pairs.");
  }
  const response = await api(force);
  if (!response.ok || !response.data?.symbols?.length) {
    throw new Error(response.message ?? "Could not load Coinbase pairs.");
  }
  cachedSymbols = response.data.symbols;
  cachedUpdatedAt = response.data.updatedAt;
  return { symbols: response.data.symbols, updatedAt: response.data.updatedAt };
}

export function useMarketSymbols(active: boolean) {
  const [symbols, setSymbols] = useState<MarketSymbol[]>(() => cachedSymbols ?? fallbackSymbols);
  const [isFallback, setIsFallback] = useState(() => !cachedSymbols);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<number | null>(() => cachedUpdatedAt);

  const load = useCallback(async (force = false) => {
    if (!force && cachedSymbols) {
      setSymbols(cachedSymbols);
      setUpdatedAt(cachedUpdatedAt);
      setIsFallback(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      if (!force && inflight) {
        const list = await inflight;
        setSymbols(list);
        setUpdatedAt(cachedUpdatedAt);
        setIsFallback(false);
        return;
      }
      const task = fetchSymbols(force).then(result => {
        setUpdatedAt(result.updatedAt);
        return result.symbols;
      });
      if (!force) inflight = task;
      const list = await task;
      setSymbols(list);
      setIsFallback(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Coinbase pairs.");
      if (!cachedSymbols) {
        setSymbols(fallbackSymbols);
        setIsFallback(true);
      }
    } finally {
      if (!force) inflight = null;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active && !cachedSymbols) void load(false);
  }, [active, load]);

  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  return { symbols, loading, error, isFallback, updatedAt, refresh };
}
