import { useEffect, useState } from "react";
import engine from "@/lib/engine.js";
import type { Pane } from "./model";
import type { Bar } from "@shared/types";
interface ChartData {
  bars: Bar[]; forming: Bar | null; mode: string; live: boolean; feedback: string; historyReady: boolean;
  loadOlder?: () => void; historyStatus?: string; historyError?: boolean;
}
type Payload = { bars?: Bar[]; before?: number | null; error?: string };
type Trade = { trade_id?: number; time?: string; price?: string; size?: string };
const blank: ChartData = { bars: [], forming: null, mode: "", live: false, feedback: "", historyReady: false };

async function getBars(symbol: string, interval: string, abort: AbortSignal, options: { recent?: boolean; before?: number } = {}) {
  const query = new URLSearchParams({ symbol, interval });
  if (options.recent) query.set("recent", "1");
  if (options.before !== undefined) query.set("before", String(options.before));
  const response = await fetch("/api/bars?" + query, { signal: AbortSignal.any([abort, AbortSignal.timeout(15000)]) });
  const payload: Payload = await response.json();
  if (!response.ok) throw Error(payload.error ?? "Market data is unavailable.");
  return { bars: engine.normalize(payload.bars ?? []), before: payload.before ?? null };
}

export function useMarket(pane: Pane, refresh: number): ChartData {
  const { symbol, interval, source, csv } = pane;
  const key = `${symbol}:${interval}:${source}:${refresh}`;
  const [snapshot, setSnapshot] = useState({ key, data: blank });
  useEffect(() => {
    const controller = new AbortController();
    const abort = controller.signal;
    const crypto = symbol.includes("-");
    const seconds = interval === "1s";
    let data = { ...blank };
    const publish = (change: Partial<ChartData>) => {
      if (abort.aborted) return;
      data = { ...data, ...change };
      setSnapshot({ key, data });
    };
    if (source === "demo") {
      const loadOlder = () => publish({ bars: [...engine.demo(symbol, interval, data.bars[0]), ...data.bars] });
      publish({ bars: engine.demo(symbol, interval), mode: "Simulated data", historyReady: true, loadOlder });
      return;
    }
    if (source === "csv") {
      publish({ bars: csv, mode: "CSV history", historyReady: true, feedback: csv.length ? "" : "Use Market data to import a CSV." });
      return;
    }
    if (location.protocol === "file:") {
      publish({ feedback: "Start the local server to connect market data." });
      return;
    }
    if (seconds && !crypto) {
      publish({ feedback: "Choose a longer interval for stock market data.", historyReady: true });
      return;
    }
    let before: number | null = null;
    let loadingOlder = false;
    async function loadOlder() {
      if (abort.aborted || loadingOlder || before === null) return;
      loadingOlder = true;
      publish({ historyStatus: "Loading older candles…", historyError: false });
      try {
        while (before !== null && !abort.aborted) {
          const cursor: number = before;
          const page = await getBars(symbol, interval, abort, { before: cursor });
          before = page.before !== null && page.before < cursor ? page.before : null;
          if (page.bars.length) {
            publish({
              bars: engine.normalize([...page.bars, ...data.bars]),
              ...(data.bars.length ? {} : { feedback: "" })
            });
            break;
          }
          if (before !== null) await new Promise(resolve => setTimeout(resolve, 500));
        }
        publish({ loadOlder: before === null ? undefined : loadOlder, historyStatus: "" });
      } catch (error) {
        publish({ historyStatus: error instanceof Error ? error.message : "Could not load older candles.", historyError: true });
      } finally {
        loadingOlder = false;
      }
    }
    publish({ mode: crypto ? "Coinbase · connecting" : "Alpaca · delayed history", feedback: "Loading market candles…" });
    if (!seconds) {
      void getBars(symbol, interval, abort).then(page => {
        before = page.before;
        publish({
          bars: engine.normalize([...page.bars, ...data.bars]),
          historyReady: true,
          loadOlder: before === null ? undefined : loadOlder,
          feedback: page.bars.length || data.bars.length ? "" : "No candles returned for this ticker and interval."
        });
        if (!page.bars.length && !data.bars.length && before !== null) void loadOlder();
      }).catch(error => publish({ feedback: error.message, historyReady: true }));
    }
    if (!crypto) return () => controller.abort();

    const step = engine.intervals[interval] * 1000;
    const bucket = (time: number) => Math.floor(time / step) * step;
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let paint: ReturnType<typeof setTimeout> | undefined;
    let retries = 0, lastMessage = Date.now(), fetching = false;
    let quote: { time: number; price: number } | undefined;
    let candle: Bar | null = null;
    let streamLive = false;
    let lastTradeId = 0;
    let closedSeconds: Bar[] = [];

    function acceptTrade(trade: Trade) {
      const id = trade.trade_id ?? 0;
      const t = bucket(Date.parse(trade.time ?? "")), price = Number(trade.price), volume = Number(trade.size);
      if (!Number.isSafeInteger(id) || id <= lastTradeId || !Number.isFinite(t)
        || !Number.isFinite(price) || price <= 0 || !Number.isFinite(volume) || volume <= 0 || (candle && t < candle.t)) return;
      lastTradeId = id;
      if (candle?.t === t) {
        candle = { ...candle, h: Math.max(candle.h, price), l: Math.min(candle.l, price), c: price, v: candle.v + volume };
      } else {
        if (candle) closedSeconds.push(candle);
        candle = { t, o: price, h: price, l: price, c: price, v: volume };
      }
    }

    function paintSeconds() {
      const forming = candle && candle.t >= bucket(Date.now()) ? candle : null;
      const last = data.bars.at(-1);
      if (candle && !forming && candle !== last) closedSeconds.push(candle);
      if (last && closedSeconds[0] === last) closedSeconds.shift();
      const replaceLast = last && closedSeconds[0]?.t === last.t;
      const bars = closedSeconds.length ? [...(replaceLast ? data.bars.slice(0, -1) : data.bars), ...closedSeconds] : data.bars;
      closedSeconds = [];
      publish({
        bars, forming,
        ...(candle ? { historyReady: true, feedback: "" } : {}),
        ...(streamLive ? { mode: "Coinbase · 1s live", live: true } : {})
      });
    }

    function updateQuote() {
      if (paint !== undefined) return;
      paint = setTimeout(() => {
        paint = undefined;
        if (seconds) return paintSeconds();
        publish({ forming: candle, ...(streamLive ? { mode: "Coinbase · Live", live: true } : {}) });
      }, 180);
    }

    async function reconcile() {
      if (fetching || abort.aborted) return;
      fetching = true;
      try {
        const { bars: recent } = await getBars(symbol, interval, abort, { recent: true });
        if (abort.aborted) return;
        const boundary = bucket(Date.now());
        const current = recent.find(bar => bar.t === boundary);
        if (current && (!candle || current.t >= candle.t)) {
          candle = current;
          if (quote && bucket(quote.time) === current.t) {
            candle = { ...current, h: Math.max(current.h, quote.price), l: Math.min(current.l, quote.price), c: quote.price };
          }
        }
        const bars = engine.normalize([...data.bars, ...recent.filter(bar => bar.t < boundary)]);
        const newHistory = bars.length !== data.bars.length
          || JSON.stringify(bars.slice(-4)) !== JSON.stringify(data.bars.slice(-4));
        publish({
          ...(newHistory ? { bars } : {}),
          forming: candle,
          ...(!streamLive ? { mode: "Coinbase · candles refreshed", live: false } : {}),
          ...(bars.length && !data.feedback.startsWith("Loading") ? { feedback: "" } : {})
        });
      } catch {
        // History reconciliation runs independently of the live trade stream.
      } finally {
        fetching = false;
      }
    }

    function connect() {
      if (abort.aborted) return;
      lastMessage = Date.now();
      const connection = new WebSocket("wss://ws-feed.exchange.coinbase.com");
      socket = connection;
      let buffered: Trade[] | undefined = seconds ? [] : undefined;
      let recentRequested = false;
      connection.onopen = () => connection.send(JSON.stringify({
        type: "subscribe", product_ids: [symbol], channels: [seconds ? "matches" : "ticker", "heartbeat"]
      }));
      async function loadRecentTrades() {
        if (recentRequested) return;
        recentRequested = true;
        let trades: Trade[] = [];
        try {
          const response = await fetch("/api/trades?" + new URLSearchParams({ symbol }), {
            signal: AbortSignal.any([abort, AbortSignal.timeout(5000)])
          });
          if (!response.ok) throw Error("Could not load recent trades.");
          const payload: { trades: Trade[] } = await response.json();
          trades = payload.trades;
        } catch {
          if (!candle && !buffered?.length) publish({ feedback: "Waiting for live crypto trades…" });
        }
        if (abort.aborted) return;
        trades.push(...(buffered ?? []));
        buffered = undefined;
        trades.sort((a, b) => (a.trade_id ?? 0) - (b.trade_id ?? 0)).forEach(acceptTrade);
        updateQuote();
      }
      connection.onmessage = event => {
        if (abort.aborted) return;
        let message: Trade & { type: string; product_id?: string };
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === "error") return connection.close();
        if (seconds && message.type === "subscriptions") {
          void loadRecentTrades();
          return;
        }
        if (message.product_id !== symbol) return;
        lastMessage = Date.now();
        if (seconds) {
          if (message.type !== "match") return;
          retries = 0;
          streamLive = true;
          if (buffered) buffered.push(message);
          else { acceptTrade(message); updateQuote(); }
          return;
        }
        if (message.type !== "ticker") return;
        const time = Date.parse(message.time ?? ""), price = Number(message.price);
        if (!Number.isFinite(time) || !Number.isFinite(price) || price <= 0 || time < (quote?.time ?? 0)) return;
        const boundary = bucket(time);
        const rolled = candle && candle.t < boundary;
        quote = { time, price };
        if (!candle || rolled) candle = { t: boundary, o: price, h: price, l: price, c: price, v: 0 };
        if (candle.t === boundary) candle = { ...candle, h: Math.max(candle.h, price), l: Math.min(candle.l, price), c: price };
        if (rolled) void reconcile();
        retries = 0;
        streamLive = true;
        updateQuote();
      };
      connection.onclose = () => {
        if (abort.aborted) return;
        streamLive = false;
        publish({ mode: "Coinbase · reconnecting", live: false });
        if (seconds && !candle) void loadRecentTrades();
        retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(5, retries++)));
      };
    }
    connect();
    if (!seconds) void reconcile();
    const polling = seconds ? setInterval(() => {
      if (data.forming && data.forming.t < bucket(Date.now())) updateQuote();
    }, 200) : setInterval(reconcile, 30000);
    const watchdog = setInterval(() => {
      if (Date.now() - lastMessage > 12000 && socket.readyState <= WebSocket.OPEN) socket.close();
    }, 4000);
    return () => {
      controller.abort();
      clearInterval(polling);
      clearInterval(watchdog);
      clearTimeout(retry);
      clearTimeout(paint);
      if (socket.readyState <= WebSocket.OPEN) socket.close();
    };
  }, [key, symbol, interval, source, csv]);
  return snapshot.key === key ? snapshot.data : blank;
}
