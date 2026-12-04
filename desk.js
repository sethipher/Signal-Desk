"use strict";

const E = DeskEngine;
const $ = selector => document.querySelector(selector);
const tickers = ["AAPL", "SPY", "NVDA", "BTC-USD", "ETH-USD", "SOL-USD"];
const sourceNames = { market: "Market", demo: "Demo", csv: "CSV" };
const studyColors = ["--study-1", "--study-2", "--study-3", "--study-4", "--study-5"];
const theme = getComputedStyle(document.documentElement);
const color = token => theme.getPropertyValue(token).trim();
const price = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 6 : 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const timeLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const intradayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fullTime = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const make = (tag, name, text) => {
  const el = document.createElement(tag);
  if (name) el.className = name;
  if (text !== undefined) el.textContent = text;
  return el;
};

const paneDefaults = ["BTC-USD", "BTC-USD", "SPY", "ETH-USD"].map((symbol, i) => ({
  symbol, interval: ["15m", "1H", "1D", "1H"][i], source: i === 2 ? "demo" : "market", csv: [],
  indicators: [{ kind: "ema", params: [i === 1 ? 34 : 20] }, { kind: "volume", params: [] }], strategies: []
}));
const rightSpace = count => Math.max(2, Math.min(12, Math.round(count * .09)));
let state = { version: 2, layout: 2, active: 0, tab: "indicators", panes: paneDefaults, drawings: {} };
try {
  const saved = JSON.parse(localStorage.getItem("signal-desk-v1"));
  if (saved?.panes?.length === 4 && [1, 2, 4].includes(saved.layout)) {
    if (!saved.version) {
      const btc = saved.panes.slice(0, saved.layout).findIndex(pane => pane.symbol === "BTC-USD");
      if (btc >= 0 && saved.panes[btc].source !== "csv") {
        saved.panes[btc].source = "market";
        saved.active = btc;
      }
      saved.version = 2;
    }
    state = saved;
  }
} catch {}
if (location.protocol === "file:" && state.panes === paneDefaults) {
  for (const pane of state.panes) pane.source = "demo";
}
let views = [];
const studyPanel = $("#study-panel");
state.drawings ??= {};
let drawingTool = "pan";
let drawingDraft = null;

const drawingKey = pane => pane.source + ":" + pane.symbol;
const drawingsFor = pane => state.drawings[drawingKey(pane)] ?? [];

function syncDrawingTools() {
  document.querySelectorAll("[data-draw]").forEach(button =>
    button.setAttribute("aria-pressed", button.dataset.draw === drawingTool));
  $("#undo-drawing").disabled = drawingsFor(state.panes[state.active]).length === 0;
  const hint = $("#drawing-hint");
  hint.hidden = drawingTool === "pan";
  if (!hint.hidden) hint.textContent = drawingTool === "level" ? "Click a price to place a horizontal level"
    : drawingDraft ? "Click the endpoint of the trendline" : "Click the starting point of the trendline";
}

function selectDrawingTool(tool) {
  const previous = drawingDraft?.view;
  drawingDraft = null;
  drawingTool = tool;
  syncDrawingTools();
  if (previous) draw(previous);
}

function placeDrawing(view, event) {
  const point = view.geometry?.pointAt(event.offsetX, event.offsetY);
  if (!point) return;
  if (drawingTool === "trend" && drawingDraft?.view !== view) {
    drawingDraft = { view, start: point };
    syncDrawingTools();
    draw(view);
    return;
  }
  if (drawingTool === "trend" && Math.abs(point.t - drawingDraft.start.t) < 1) return;
  const drawing = drawingTool === "level" ? { kind: "level", price: point.price }
    : { kind: "trend", start: drawingDraft.start, end: point };
  const key = drawingKey(view.pane);
  (state.drawings[key] ??= []).push(drawing);
  selectDrawingTool("pan");
  views.filter(other => drawingKey(other.pane) === key).forEach(draw);
  save();
}

function save() {
  const notice = $("#workspace-notice");
  try {
    localStorage.setItem("signal-desk-v1", JSON.stringify(state));
    notice.hidden = true;
  } catch {
    notice.textContent = "Browser storage unavailable or full";
    notice.hidden = false;
  }
}

function selectOptions(select, options, selected) {
  for (const [value, label] of Object.entries(options)) {
    const option = make("option", "", label);
    option.value = value;
    select.append(option);
  }
  select.value = selected;
}

function selection() {
  const pane = state.panes[state.active];
  views.forEach((v, i) => v.node.classList.toggle("active", state.active === i));
  $("#active-title").textContent = pane.symbol;
  $("#active-interval").textContent = pane.source === "csv" ? "CSV" : pane.interval;
  const controls = $("#chart-controls");
  const toolbar = views[state.active]?.toolbar;
  if (toolbar && controls.firstChild !== toolbar) controls.replaceChildren(toolbar);
  renderInspector();
  syncDrawingTools();
  save();
}

function createPane(pane, index) {
  const node = make("article", "pane");
  node.setAttribute("aria-label", `Chart ${index + 1}`);
  const toolbar = make("div", "chart-toolbar");
  const form = make("form", "ticker-form");
  const symbol = make("input");
  Object.assign(symbol, { type: "text", value: pane.symbol, maxLength: 24, required: true, spellcheck: false });
  symbol.setAttribute("aria-label", `Ticker for chart ${index + 1}`);
  symbol.setAttribute("list", "known-tickers");
  const go = make("button", "", "Go");
  form.append(symbol, go);
  const timeframes = make("div", "timeframes");
  timeframes.setAttribute("role", "group");
  timeframes.setAttribute("aria-label", "Candle interval");
  for (const timeframe of Object.keys(E.intervals)) {
    const button = make("button", "", timeframe);
    button.type = "button";
    button.dataset.timeframe = timeframe;
    button.addEventListener("click", () => {
      if (timeframe === pane.interval) return;
      pane.interval = timeframe;
      selection();
      load(view);
    });
    timeframes.append(button);
  }
  const source = make("select");
  source.setAttribute("aria-label", "Data source");
  selectOptions(source, sourceNames, pane.source);
  const reset = make("button", "", "Reset");
  reset.title = "Return to the latest candles and reset zoom";
  const refresh = make("button", "", "Refresh");
  refresh.hidden = pane.source !== "market";
  toolbar.append(form, timeframes, source, reset, refresh);
  const title = make("div", "chart-title");
  const heading = make("h3", "", pane.symbol);
  const latest = make("strong");
  const mode = make("span", "market-state");
  title.append(heading, latest, mode);
  const readout = make("div", "readout");
  const feedback = make("div", "chart-feedback");
  feedback.setAttribute("role", "status");
  const plot = make("div", "plot");
  const canvas = make("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Candlestick chart for ${pane.symbol}`);
  plot.append(canvas);
  node.append(title, readout, feedback, plot);
  const view = { node, toolbar, canvas, plot, pane, symbol, heading, latest, mode, readout, feedback, timeframes, source, refresh,
    bars: [], studies: [], tests: [], hover: null, count: 86, offset: -rightSpace(86), request: 0 };
  const observer = new ResizeObserver(() => draw(view));
  view.observer = observer;
  observer.observe(plot);
  node.addEventListener("focusin", () => activate(index));
  node.addEventListener("pointerdown", () => activate(index), { capture: true });
  form.addEventListener("submit", event => {
    event.preventDefault();
    setSymbol(index, symbol.value);
  });
  source.addEventListener("change", () => {
    pane.source = source.value;
    if (pane.source === "csv" && pane.csv.length === 0) openData();
    selection();
    load(view);
  });
  reset.addEventListener("click", () => {
    view.count = 86;
    view.offset = -rightSpace(Math.min(view.count, view.geometry?.length ?? view.count));
    view.hover = null;
    draw(view);
  });
  refresh.addEventListener("click", () => load(view));
  wirePlot(view);
  return view;
}

function activate(index) {
  if (state.active === index) return;
  if (drawingDraft) selectDrawingTool(drawingTool);
  state.active = index;
  selection();
}

function setSymbol(index, value) {
  const view = views[index];
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/.test(symbol)) {
    view.feedback.textContent = "Use a ticker like AAPL or a crypto pair like BTC-USD.";
    return;
  }
  if (view.pane.source === "csv" && symbol !== view.pane.symbol) view.pane.source = "demo";
  view.pane.symbol = symbol;
  selection();
  load(view);
}

function renderBoard() {
  if (drawingDraft) selectDrawingTool(drawingTool);
  const charts = $("#charts");
  for (const old of views) {
    old.observer.disconnect();
    old.liveCleanup?.();
    old.request++;
  }
  views = state.panes.slice(0, state.layout).map(createPane);
  charts.dataset.layout = state.layout;
  charts.replaceChildren(...views.map(view => view.node));
  document.querySelectorAll("[data-layout]:is(button)").forEach(button =>
    button.setAttribute("aria-pressed", Number(button.dataset.layout) === state.layout));
  selection();
  views.forEach(load);
}

async function load(view) {
  if (drawingDraft?.view === view) selectDrawingTool(drawingTool);
  const request = ++view.request;
  view.liveCleanup?.();
  view.liveCleanup = null;
  view.liveBar = null;
  view.liveQuote = null;
  const { pane } = view;
  view.symbol.value = pane.symbol;
  view.heading.textContent = pane.symbol;
  view.canvas.setAttribute("aria-label", `Candlestick chart for ${pane.symbol}`);
  view.source.value = pane.source;
  for (const button of view.timeframes.children) {
    button.disabled = pane.source === "csv";
    button.setAttribute("aria-pressed", !button.disabled && button.dataset.timeframe === pane.interval);
  }
  view.refresh.hidden = pane.source !== "market";
  const isCrypto = pane.symbol.includes("-");
  view.mode.dataset.live = "false";
  view.mode.textContent = pane.source === "demo" ? "Simulated data" : pane.source === "csv" ? "CSV history" : isCrypto ? "Coinbase · connecting" : "Alpaca · delayed history";
  view.feedback.textContent = "";
  view.bars = [];
  view.hover = null;
  view.offset = -rightSpace(view.count);
  if (pane.source === "demo") view.bars = E.demo(pane.symbol, pane.interval);
  if (pane.source === "csv") {
    view.bars = pane.csv;
    if (!view.bars.length) view.feedback.textContent = "Use Market data to import a CSV.";
  }
  if (pane.source === "market") {
    if (isCrypto && location.protocol !== "file:") view.liveCleanup = connectCrypto(view, request);
    view.feedback.textContent = "Loading market candles…";
    updateStudies(view);
    try {
      const path = new URLSearchParams({ symbol: pane.symbol, interval: pane.interval });
      if (location.protocol === "file:") throw Error("Start the local server to connect market data.");
      const response = await fetch("/api/bars?" + path, { signal: AbortSignal.timeout(22000) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Market data is unavailable.");
      if (request !== view.request) return;
      view.bars = E.normalize([...result.bars, ...view.bars]);
      view.feedback.textContent = view.bars.length ? "" : "No candles returned for this ticker and interval.";
    } catch (error) {
      if (request !== view.request) return;
      view.feedback.textContent = error.name === "TimeoutError" ? "Market request timed out. Use Refresh to retry." : error.message;
    }
  }
  updateStudies(view);
}

function connectCrypto(view, requestId) {
  const { symbol, interval } = view.pane;
  const step = E.intervals[interval] * 1000;
  const query = new URLSearchParams({ symbol, interval, recent: "1" });
  let socket, retry, watchdog, redraw, poll, retries = 0, active = true, fetching = false, lastMessage = 0;
  const current = () => active && view.request === requestId;
  const status = (text, live = false) => {
    view.mode.dataset.live = String(live);
    view.mode.textContent = "Coinbase · " + text;
  };
  const scheduleDraw = () => {
    if (redraw) return;
    redraw = setTimeout(() => {
      redraw = null;
      if (current()) paint();
    }, 220);
  };
  function paint() {
    const latest = view.liveQuote?.price ?? view.liveBar?.c ?? view.bars.at(-1)?.c;
    if (latest !== undefined) view.latest.textContent = price(latest);
    draw(view);
  }
  async function refreshCandles() {
    if (fetching || !current()) return;
    fetching = true;
    try {
      const response = await fetch("/api/bars?" + query, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) return;
      const result = await response.json();
      if (!current()) return;
      const boundary = Math.floor(Date.now() / step) * step;
      const recent = E.normalize(result.bars);
      const snapshot = recent.find(bar => bar.t === boundary);
      if (snapshot && (!view.liveBar || view.liveBar.t <= snapshot.t)) view.liveBar = snapshot;
      const closed = recent.filter(bar => bar.t < boundary);
      const lastClosed = closed.at(-1);
      if (lastClosed && (lastClosed.t >= (view.bars.at(-1)?.t ?? 0))) {
        const merged = E.normalize([...view.bars, ...closed]);
        if (JSON.stringify(merged.slice(-4)) !== JSON.stringify(view.bars.slice(-4))) {
          view.bars = merged.slice(-1200);
          updateStudies(view, false);
        }
      }
      if (!view.liveQuote || Date.now() - lastMessage > 12000) status("candles refreshed");
      scheduleDraw();
    } catch {
      // The live trade connection and the periodic candle fetch retry independently.
    } finally {
      fetching = false;
    }
  }
  function open() {
    if (!current()) return;
    socket = new WebSocket("wss://ws-feed.exchange.coinbase.com");
    lastMessage = Date.now();
    socket.onopen = () => socket.send(JSON.stringify({ type: "subscribe", product_ids: [symbol], channels: ["ticker", "heartbeat"] }));
    socket.onmessage = event => {
      if (!current()) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === "error") {
        status("feed unavailable");
        socket.close();
        return;
      }
      if (message.product_id !== symbol) return;
      lastMessage = Date.now();
      if (message.type !== "ticker") return;
      const t = Date.parse(message.time), tradePrice = Number(message.price);
      if (!Number.isFinite(t) || !Number.isFinite(tradePrice) || tradePrice <= 0 || t < (view.liveQuote?.t ?? 0)) return;
      const boundary = Math.floor(t / step) * step;
      const previous = view.liveQuote;
      view.liveQuote = { t, price: tradePrice };
      if (!view.liveBar || view.liveBar.t < boundary) {
        view.liveBar = { t: boundary, o: tradePrice, h: tradePrice, l: tradePrice, c: tradePrice, v: 0 };
        if (previous && Math.floor(previous.t / step) * step < boundary) refreshCandles();
      }
      if (view.liveBar.t === boundary) {
        view.liveBar = { ...view.liveBar, h: Math.max(view.liveBar.h, tradePrice), l: Math.min(view.liveBar.l, tradePrice), c: tradePrice };
      }
      retries = 0;
      status("Live", true);
      scheduleDraw();
    };
    socket.onclose = () => {
      if (!current()) return;
      view.liveQuote = null;
      status("reconnecting");
      retry = setTimeout(open, Math.min(30000, 1000 * 2 ** Math.min(5, retries++)));
    };
  }
  open();
  refreshCandles();
  poll = setInterval(refreshCandles, 30000);
  watchdog = setInterval(() => {
    if (Date.now() - lastMessage > 12000 && socket.readyState <= WebSocket.OPEN) socket.close();
  }, 4000);
  return () => {
    active = false;
    clearTimeout(retry);
    clearTimeout(redraw);
    clearInterval(poll);
    clearInterval(watchdog);
    if (socket.readyState <= WebSocket.OPEN) socket.close();
  };
}

function updateStudies(view, updatePanel = true) {
  view.studies = view.pane.indicators.map((study, i) => ({
    ...study, token: studyColors[i % studyColors.length], series: E.series(view.bars, study)
  }));
  view.tests = view.pane.strategies.map((study, i) => ({
    ...study, token: studyColors[(i + 2) % studyColors.length], ...E.backtest(view.bars, study)
  }));
  const latest = view.liveQuote?.price ?? view.liveBar?.c ?? view.bars.at(-1)?.c;
  view.latest.textContent = latest === undefined ? "" : price(latest);
  draw(view);
  if (views[state.active] === view && (updatePanel || state.tab === "strategies")) renderInspector();
}

function renderInspector() {
  const key = state.tab;
  const view = views[state.active];
  if (!view) return;
  const pane = view.pane;
  const isStrategy = key === "strategies";
  const definitions = E[key];
  const root = $("#study-body");
  const previous = root.querySelector("select")?.value;
  document.querySelectorAll("[data-tab]").forEach(button => {
    const expanded = !studyPanel.hidden && button.dataset.tab === key;
    button.setAttribute("aria-pressed", expanded);
    button.setAttribute("aria-expanded", expanded);
  });
  const form = make("form", "study-form");
  const field = make("label", "", isStrategy ? "Strategy" : "Indicator");
  const select = make("select");
  selectOptions(select, Object.fromEntries(Object.entries(definitions).map(([id, definition]) => [id, definition.name])),
    Object.hasOwn(definitions, previous ?? "") ? previous : Object.keys(definitions)[0]);
  field.append(select);
  const fields = make("div", "fields");
  const feedback = make("p", "study-meta");
  feedback.setAttribute("role", "status");
  const add = make("button", "primary", isStrategy ? "Run backtest" : "Add indicator");
  form.append(field, fields, add, feedback);
  function paramsFields() {
    const definition = definitions[select.value];
    const specs = isStrategy ? [...definition.params, E.fee] : definition.params;
    fields.replaceChildren(...specs.map(([name, value, min, max, step = 1]) => {
      const label = make("label", "", name);
      const input = make(typeof min === "object" ? "select" : "input");
      if (typeof min === "object") selectOptions(input, min, value);
      else Object.assign(input, { type: "number", value, min, max, step, required: true });
      label.append(input);
      return label;
    }));
    fields.hidden = specs.length === 0;
    feedback.textContent = "";
  }
  select.addEventListener("change", paramsFields);
  paramsFields();
  form.addEventListener("submit", event => {
    event.preventDefault();
    const kind = select.value;
    const params = [...fields.querySelectorAll("input, select")].map(input =>
      input.type === "number" ? Number(input.value) : input.value);
    if (["cross", "smaCross", "macd"].includes(kind) && params[0] >= params[1]) {
      feedback.textContent = "Fast length must be shorter than slow length.";
      return;
    }
    if (kind === "reversion" && params[1] >= params[2]) {
      feedback.textContent = "The buy threshold must be lower than the sell threshold.";
      return;
    }
    pane[key].push({ kind, params });
    save();
    updateStudies(view);
    root.querySelector(".primary")?.focus();
  });
  const list = make("ul", "study-list");
  const items = isStrategy ? view.tests : view.studies;
  items.forEach((item, i) => {
    const row = make("li", "study-row");
    const desc = make("div");
    const name = make("h3");
    const swatch = make("span", "swatch");
    swatch.style.setProperty("--study-color", `var(${item.token})`);
    name.append(swatch, document.createTextNode(definitions[item.kind].name));
    const parameters = definitions[item.kind].params.flatMap(([label, , options], j) => {
      if (typeof options === "object") return [options[item.params[j]]];
      if (item.kind === "rules" && ((j === 4 && item.params[0] !== "lowRsi") || (j === 5 && item.params[1] !== "highRsi"))) return [];
      return [`${label} ${item.params[j]}`];
    });
    if (isStrategy) parameters.push(`${item.params.at(-1)} bps per fill`);
    desc.append(name);
    if (parameters.length) desc.append(make("p", "study-meta", parameters.join(" / ")));
    if (isStrategy) {
      const summary = view.bars.length
        ? `${item.total >= 0 ? "+" : ""}${item.total.toFixed(2)}% return / ${item.closed} closed / ${item.wins} wins / ${item.drawdown.toFixed(2)}% drawdown${item.open ? " / open position" : ""}`
        : "Waiting for chart data.";
      desc.append(make("p", "study-meta", summary));
    }
    const remove = make("button", "", "×");
    remove.setAttribute("aria-label", `Remove ${definitions[item.kind].name} ${i + 1}`);
    remove.addEventListener("click", () => {
      pane[key].splice(i, 1);
      save();
      updateStudies(view);
      (root.querySelectorAll(".study-row button")[i] ?? root.querySelector(".primary"))?.focus();
    });
    row.append(desc, remove);
    list.append(row);
  });
  root.replaceChildren(form, list);
  if (items.length === 0) root.append(make("p", "study-empty subtle", isStrategy ? "No strategies on this chart." : "No indicators on this chart."));
  if (isStrategy) root.append(make("p", "model-note", "Each test runs independently over the loaded candles. Long only, full equity, signals at close and fills at next open. Open positions use the final close. Fees are included and slippage is omitted."));
}

function wirePlot(view) {
  let drag = null;
  view.plot.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (drawingTool !== "pan") {
      placeDrawing(view, event);
      return;
    }
    view.plot.setPointerCapture(event.pointerId);
    view.plot.classList.add("dragging");
    drag = { x: event.clientX, offset: view.offset };
  });
  view.plot.addEventListener("pointermove", event => {
    view.hover = { x: event.offsetX, y: event.offsetY };
    if (drag && view.geometry) {
      view.offset = drag.offset + Math.round((event.clientX - drag.x) / view.geometry.step);
    }
    draw(view);
  });
  const finish = () => {
    drag = null;
    view.plot.classList.remove("dragging");
  };
  view.plot.addEventListener("lostpointercapture", finish);
  view.plot.addEventListener("pointerup", finish);
  view.plot.addEventListener("pointerleave", () => {
    view.hover = null;
    draw(view);
  });
  view.plot.addEventListener("wheel", event => {
    if (!view.geometry) return;
    event.preventDefault();
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      const delta = event.deltaX || event.deltaY;
      view.offset -= Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) / view.geometry.step));
      draw(view);
      return;
    }
    const anchor = view.geometry ? Math.max(0, Math.min(1, (event.offsetX - 8) / view.geometry.width)) : 1;
    const before = Math.min(view.count, view.geometry.length);
    view.count = Math.min(view.geometry.length, Math.max(12, Math.round(before * (event.deltaY < 0 ? .83 : 1.2))));
    view.offset += Math.round((before - view.count) * (1 - anchor));
    draw(view);
  }, { passive: false });
}

function chartTime(bars, stepMs) {
  const last = bars.length - 1;
  const atIndex = index => {
    if (index <= 0) return bars[0].t + index * stepMs;
    if (index >= last) return bars[last].t + (index - last) * stepMs;
    const before = Math.floor(index);
    return bars[before].t + (index - before) * (bars[before + 1].t - bars[before].t);
  };
  const atTime = time => {
    if (time <= bars[0].t) return (time - bars[0].t) / stepMs;
    if (time >= bars[last].t) return last + (time - bars[last].t) / stepMs;
    let i = 0, j = last;
    while (j - i > 1) {
      const mid = Math.floor((i + j) / 2);
      if (bars[mid].t <= time) i = mid;
      else j = mid;
    }
    return i + (time - bars[i].t) / (bars[j].t - bars[i].t);
  };
  return { atIndex, atTime };
}

function draw(view) {
  if (!view) return;
  const { canvas, plot } = view;
  const closed = view.bars;
  const snapshot = view.liveBar;
  const quote = view.liveQuote;
  const stepMs = E.intervals[view.pane.interval] * 1000;
  const live = quote && snapshot && Math.floor(quote.t / stepMs) * stepMs === snapshot.t
    ? { ...snapshot, h: Math.max(snapshot.h, quote.price), l: Math.min(snapshot.l, quote.price), c: quote.price } : snapshot;
  const bars = live && live.t > (closed.at(-1)?.t ?? 0) ? [...closed, live] : closed;
  const { width, height } = plot.getBoundingClientRect();
  if (width < 110 || height < 40) return;
  const scale = devicePixelRatio || 1;
  const pixelsWide = Math.round(width * scale), pixelsHigh = Math.round(height * scale);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!bars.length) {
    view.readout.textContent = "";
    view.geometry = null;
    return;
  }
  const count = Math.min(view.count, bars.length);
  const futureLimit = Math.max(0, count - Math.min(4, count));
  view.offset = Math.max(-futureLimit, Math.min(bars.length - count, view.offset));
  const virtualEnd = bars.length - view.offset, virtualStart = virtualEnd - count;
  const start = Math.max(0, virtualStart), end = Math.min(bars.length, virtualEnd);
  const left = 8, right = width - 70, top = 12, bottom = height - 26;
  const chartWidth = right - left, step = chartWidth / count;
  const x = i => left + (i - virtualStart + .5) * step;
  const lower = view.studies.filter(study => ["volume", "rsi", "macd"].includes(study.kind));
  const groups = new Map();
  for (const study of lower) {
    if (!groups.has(study.kind)) groups.set(study.kind, []);
    groups.get(study.kind).push(study);
  }
  const strip = Math.min(72, (bottom - top) * .49 / Math.max(1, groups.size));
  const priceBottom = bottom - strip * groups.size;
  const visible = bars.slice(start, end);
  let lo = Math.min(...visible.map(bar => bar.l)), hi = Math.max(...visible.map(bar => bar.h));
  const overlays = view.studies.filter(study => !lower.includes(study));
  for (const study of overlays) for (const values of study.series) {
    for (let i = start; i < Math.min(end, values.length); i++) if (values[i] !== null) {
      lo = Math.min(lo, values[i]);
      hi = Math.max(hi, values[i]);
    }
  }
  const pad = (hi - lo) * .07 || hi * .03;
  lo -= pad;
  hi += pad;
  const y = value => priceBottom - (value - lo) / (hi - lo) * (priceBottom - top);
  const time = chartTime(bars, stepMs);
  const xAtTime = timestamp => x(time.atTime(timestamp));
  const pointAt = (px, py) => {
    if (px < left || px > right || py < top || py > priceBottom) return null;
    const index = virtualStart + (px - left) / step - .5;
    return { t: time.atIndex(index), price: lo + (priceBottom - py) / (priceBottom - top) * (hi - lo) };
  };
  view.geometry = { step, width: chartWidth, length: bars.length, pointAt };
  ctx.font = "11px " + color("--numbers");
  ctx.textBaseline = "middle";
  function line(x1, y1, x2, y2, stroke) {
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function label(text, atX, atY) {
    ctx.fillStyle = color("--muted");
    ctx.fillText(text, atX, atY);
  }
  for (let n = 0; n < 5; n++) {
    const level = lo + (hi - lo) * n / 4;
    line(left, y(level), right, y(level), color("--grid"));
    label(price(level), right + 7, y(level));
  }
  line(right, top, right, bottom, color("--rule"));
  const ticks = Math.max(2, Math.floor(chartWidth / 80));
  let previousDate;
  for (let j = 0; j < ticks; j++) {
    const i = virtualStart + Math.floor(j * count / ticks);
    line(x(i), top, x(i), bottom, color("--grid"));
    if (i < start || i >= end) continue;
    const date = timeLabel.format(bars[i].t);
    const tick = date === previousDate ? intradayLabel.format(bars[i].t) : date;
    label(tick, Math.min(right - 36, Math.max(left, x(i) - 12)), height - 12);
    previousDate = date;
  }
  const candleWidth = Math.max(1, Math.min(12, step * .69));
  visible.forEach((bar, offset) => {
    const atX = x(start + offset);
    const stroke = color(bar.c >= bar.o ? "--up" : "--down");
    line(atX, y(bar.h), atX, y(bar.l), stroke);
    ctx.fillStyle = stroke;
    ctx.fillRect(atX - candleWidth / 2, Math.min(y(bar.o), y(bar.c)), candleWidth, Math.max(1, Math.abs(y(bar.c) - y(bar.o))));
  });
  function studyLine(values, transform, stroke, opacity) {
    ctx.strokeStyle = stroke;
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    let started = false;
    for (let i = start; i < Math.min(end, values.length); i++) {
      if (values[i] === null) { started = false; continue; }
      if (started) ctx.lineTo(x(i), transform(values[i]));
      else ctx.moveTo(x(i), transform(values[i]));
      started = true;
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const study of overlays) study.series.forEach((values, i) =>
    studyLine(values, y, color(study.token), study.kind === "boll" && i === 1 ? .48 : .94));
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, chartWidth, priceBottom - top);
  ctx.clip();
  const drawingColor = color("--accent");
  const trend = (a, b) => line(xAtTime(a.t), y(a.price), xAtTime(b.t), y(b.price), drawingColor);
  for (const drawing of drawingsFor(view.pane)) {
    if (drawing.kind === "level") {
      const atY = y(drawing.price);
      line(left, atY, right, atY, drawingColor);
    } else trend(drawing.start, drawing.end);
  }
  if (drawingDraft?.view === view) {
    const startPoint = drawingDraft.start;
    const hoverPoint = view.hover && pointAt(view.hover.x, view.hover.y);
    if (hoverPoint) {
      ctx.setLineDash([4, 3]);
      trend(startPoint, hoverPoint);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = drawingColor;
    ctx.beginPath();
    ctx.arc(xAtTime(startPoint.t), y(startPoint.price), 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
  for (const drawing of drawingsFor(view.pane)) {
    if (drawing.kind !== "level") continue;
    const atY = y(drawing.price);
    if (atY < top + 7 || atY > priceBottom - 7) continue;
    ctx.fillStyle = drawingColor;
    ctx.fillRect(right + 2, atY - 7, width - right - 2, 14);
    ctx.fillStyle = color("--accent-ink");
    ctx.fillText(price(drawing.price), right + 6, atY);
  }
  let row = 0;
  for (const [kind, studies] of groups) {
    const upper = priceBottom + strip * row++;
    const base = upper + strip;
    line(left, upper, right, upper, color("--rule"));
    if (kind === "volume") {
      const max = Math.max(1, ...visible.map(bar => bar.v));
      ctx.globalAlpha = .5;
      visible.forEach((bar, i) => {
        ctx.fillStyle = color(bar.c >= bar.o ? "--up" : "--down");
        const barHeight = (strip - 12) * bar.v / max;
        ctx.fillRect(x(start + i) - candleWidth / 2, base - barHeight, candleWidth, barHeight);
      });
      ctx.globalAlpha = 1;
      label("Vol", right + 7, upper + 10);
      continue;
    }
    let min = 0, max = kind === "rsi" ? 100 : 0;
    if (kind === "macd") for (const study of studies) for (const values of study.series) {
      for (let i = start; i < Math.min(end, values.length); i++) if (values[i] !== null) {
        min = Math.min(min, values[i]);
        max = Math.max(max, values[i]);
      }
    }
    const transform = v => base - 4 - (v - min) / ((max - min) || 1) * (strip - 8);
    for (const level of kind === "rsi" ? [30, 70] : [0]) line(left, transform(level), right, transform(level), color("--grid"));
    for (const study of studies) study.series.forEach((values, i) => studyLine(values, transform, color(study.token), i ? .55 : 1));
    label(E.indicators[kind].label, right + 7, upper + 10);
  }
  view.tests.forEach(test => test.marks.forEach(mark => {
    if (mark.i < start || mark.i >= end) return;
    const atX = x(mark.i), atY = y(bars[mark.i].o);
    ctx.fillStyle = color(test.token);
    ctx.beginPath();
    ctx.moveTo(atX, atY + (mark.side === 1 ? -6 : 6));
    ctx.lineTo(atX - 4, atY + (mark.side === 1 ? 2 : -2));
    ctx.lineTo(atX + 4, atY + (mark.side === 1 ? 2 : -2));
    ctx.fill();
  }));
  let bar = bars.at(-1);
  if (view.hover && view.hover.x >= left && view.hover.x <= right && view.hover.y <= bottom) {
    const i = Math.min(virtualEnd - 1, virtualStart + Math.floor((view.hover.x - left) / step));
    if (i >= start && i < end) bar = bars[i];
    line(x(i), top, x(i), bottom, color("--muted"));
    if (view.hover.y >= top) line(left, view.hover.y, right, view.hover.y, color("--rule"));
  }
  view.readout.textContent = `${fullTime.format(bar.t)} UTC${bar === live ? " (forming)" : ""}  |  O ${price(bar.o)}  H ${price(bar.h)}  L ${price(bar.l)}  C ${price(bar.c)}  V ${compact.format(bar.v)}`;
}

async function openData() {
  const dialog = $("#data-dialog");
  if (!dialog.open) dialog.showModal();
  const status = $("#connection-state");
  if (location.protocol === "file:") {
    status.textContent = "Direct file mode. Start the local server for Coinbase or Alpaca.";
    return;
  }
  status.textContent = "Checking local data connection…";
  try {
    const response = await fetch("/api/status");
    const result = await response.json();
    status.textContent = result.stockConfigured ? "Alpaca keys configured. Select Market on a chart to load history." : "Coinbase needs no keys. For stocks, configure Alpaca keys or import a CSV.";
  } catch {
    status.textContent = "Local market data server unavailable. CSV import and demo charts are available.";
  }
}

$("#csv-file").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  const index = state.active;
  try {
    const bars = E.parseCsv(await file.text());
    const pane = state.panes[index];
    pane.csv = bars;
    pane.source = "csv";
    save();
    selection();
    load(views[index]);
    $("#import-status").textContent = `Imported ${bars.length.toLocaleString()} candles into ${pane.symbol}.`;
  } catch (error) {
    $("#import-status").textContent = error.message;
  }
  event.target.value = "";
});
$("#source-button").addEventListener("click", openData);
const suggestions = make("datalist");
suggestions.id = "known-tickers";
for (const symbol of tickers) {
  const option = make("option");
  option.value = symbol;
  suggestions.append(option);
}
document.body.append(suggestions);
document.querySelectorAll("button[data-layout]").forEach(button => button.addEventListener("click", () => {
  state.layout = Number(button.dataset.layout);
  state.active = Math.min(state.active, state.layout - 1);
  renderBoard();
}));
document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
  studyPanel.hidden = !studyPanel.hidden && state.tab === button.dataset.tab;
  state.tab = button.dataset.tab;
  selection();
}));
$("#close-studies").addEventListener("click", () => {
  studyPanel.hidden = true;
  renderInspector();
  document.querySelector(`[data-tab="${state.tab}"]`)?.focus();
});
document.querySelectorAll("[data-draw]").forEach(button => button.addEventListener("click", () =>
  selectDrawingTool(button.dataset.draw === drawingTool ? "pan" : button.dataset.draw)));
$("#undo-drawing").addEventListener("click", () => {
  const pane = state.panes[state.active];
  drawingsFor(pane).pop();
  const key = drawingKey(pane);
  views.filter(view => drawingKey(view.pane) === key).forEach(draw);
  syncDrawingTools();
  save();
});
document.addEventListener("keydown", event => {
  if ($("#data-dialog").open) return;
  if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "j") {
    event.preventDefault();
    if (!event.repeat) selectDrawingTool("level");
  } else if (event.key === "Escape" && drawingTool !== "pan") {
    event.preventDefault();
    selectDrawingTool("pan");
  }
}, true);
const fullscreenButton = $("#fullscreen-button");
fullscreenButton.hidden = !document.fullscreenEnabled;
fullscreenButton.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    const notice = $("#workspace-notice");
    notice.textContent = "This browser could not enter full screen.";
    notice.hidden = false;
  }
});
document.addEventListener("fullscreenchange", () => {
  const active = Boolean(document.fullscreenElement);
  fullscreenButton.textContent = active ? "Exit full screen" : "Full screen";
  fullscreenButton.setAttribute("aria-pressed", active);
});
renderBoard();
