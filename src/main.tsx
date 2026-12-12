import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import engine from "../engine.js";
import { PriceChart } from "./PriceChart";
import { Studies } from "./Studies";
import { Sidebar } from "./components/sidebar.js";
import { TopBar } from "./components/topbar";
import { DetachedWorkspaceBar, WorkspaceTabs } from "./components/workspace-tabs";
import { ChartLinkMenu } from "./components/chart-link-menu";
import { useMarket } from "./useMarket";
import { drawingKey, emptyDrawings, formatPrice, storageKey } from "./model";
import type { Anchor, Bar, Drawing, Interval, Layout, Pane, Source, StrategyResult, StudyTab, Tool, Workspace } from "./model";
import { addWorkspaceTab, closeWorkspaceTab, dockedWorkspaceTabs, moveWorkspaceTab, originalWorkspace, readWorkspaceTabs, renameWorkspaceTab, workspaceKey, workspaceTabsKey } from "./workspaces";
import type { WorkspaceTabs as Tabs } from "./workspaces";
import type { DesktopWindows } from "./desktop-workspaces";
import { updateChart } from "./chart-links";
import type { ChartLinkSignal, DateRange } from "./chart-links";
import { useChartLinks } from "./useChartLinks";
import { editWorkspace, getStored, removeStored, serializeWorkspaceEdits, setStored, useStored, workspaceSnapshot } from "./workspace-storage";

const priceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const secondPriceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const quantity = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function ChartPane({ pane, index, active, activate, onPoint, onDrawingChange, start, drawings, tool, reset, refresh, onTests,
	linkedTime, linkedRange, onLinkSignal }: {
	pane: Pane; index: number; active: boolean; activate(): void; onPoint(anchor: Anchor): void; start?: Anchor;
	onDrawingChange(drawing: Drawing, replacement?: Drawing): void;
	drawings: Drawing[]; tool: Tool; reset: number; refresh: number; onTests(index: number, tests: StrategyResult[]): void;
	linkedTime?: number | null; linkedRange?: DateRange; onLinkSignal(signal: ChartLinkSignal): void;
}) {
	const data = useMarket(pane, refresh);
	const [hover, setHover] = useState<Bar | null>(null);
	const dataset = `${pane.symbol}:${pane.interval}:${pane.source}:${refresh}`;
	useEffect(() => setHover(null), [dataset, reset]);
	const tests = useMemo(() => data.bars.length ? pane.strategies.map(study => engine.backtest(data.bars, study)) : [], [data.bars, pane.strategies]);
	useEffect(() => onTests(index, tests), [onTests, index, tests]);
	const latest = data.forming ?? data.bars.at(-1);
	const bar = hover ?? latest;
	return <article className={`pane${active ? " active" : ""}`} aria-label={`Chart ${index + 1}`} onPointerDownCapture={activate}>
		<div className="chart-title">
			<h3>{pane.symbol}</h3>
			{latest && <strong>{formatPrice(latest.c)}</strong>}
			<span className="market-state" data-live={data.live}>{data.mode}</span>
		</div>
		<div className="readout">{bar && <>{(pane.interval === "1s" ? secondPriceDate : priceDate).format(bar.t)} UTC{data.forming?.t === bar.t ? " (forming)" : ""} | O {formatPrice(bar.o)} H {formatPrice(bar.h)} L {formatPrice(bar.l)} C {formatPrice(bar.c)} V {quantity.format(bar.v)}</>}</div>
		{data.feedback && <div className="chart-feedback" role="status">{data.feedback}</div>}
		<PriceChart symbol={pane.symbol} interval={pane.interval} dataset={dataset} bars={data.bars} forming={data.forming} historyReady={data.historyReady}
			active={active} indicators={pane.indicators} tests={tests} reset={reset} tool={tool} start={start} drawings={drawings}
			onPoint={onPoint} onHover={setHover} onDrawingChange={onDrawingChange}
			linkedTime={linkedTime} linkedRange={linkedRange} onLinkSignal={onLinkSignal}
			loadOlder={data.loadOlder} historyStatus={data.historyStatus} historyError={data.historyError} />
	</article>;
}

function WorkspaceView({ id }: { id: string }) {
	const raw = useStored(workspaceKey(id), id === originalWorkspace ? storageKey : undefined);
	const state = workspaceSnapshot(id, raw);
	const [panel, setPanel] = useState(false);
	const [tool, setTool] = useState<Tool>("pan");
	const [draft, setDraft] = useState<{ index: number; start: Anchor }>();
	const [resets, setResets] = useState([0, 0, 0, 0]);
	const [refreshes, setRefreshes] = useState([0, 0, 0, 0]);
	const [tests, setTests] = useState<Record<number, StrategyResult[]>>({});
	const [notice, setNotice] = useState("");
	const [symbolError, setSymbolError] = useState("");
	const [connection, setConnection] = useState("");
	const [importStatus, setImportStatus] = useState("");
	const dialog = useRef<HTMLDialogElement>(null);
	const pane = state.panes[state.active];
	const storageError = () => setNotice("Workspace changes could not be saved.");
	const links = useChartLinks(id, state, storageError);
	const recordTests = useCallback((index: number, results: StrategyResult[]) => {
		setTests(current => ({ ...current, [index]: results }));
	}, []);

	useEffect(() => {
		const key = (event: KeyboardEvent) => {
			if (dialog.current?.open) return;
			if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "j") {
				event.preventDefault();
				if (!event.repeat) { setDraft(undefined); setTool("level"); }
			} else if (event.key === "Escape") {
				setDraft(undefined);
				setTool("pan");
			}
		};
		document.addEventListener("keydown", key, true);
		return () => {
			document.removeEventListener("keydown", key, true);
		};
	}, []);

	function setState(edit: (previous: Workspace) => Workspace) {
		void serializeWorkspaceEdits(() => {
			if (!editWorkspace(id, edit)) storageError();
		}).catch(storageError);
	}
	function updatePane(index: number, patch: Partial<Pane>) {
		setState(previous => ({ ...previous, panes: previous.panes.map((item, i) => i === index ? updateChart(item, patch) : item) }));
	}
	function activate(index: number) {
		if (index === state.active) return;
		setSymbolError("");
		setDraft(previous => previous?.index === index ? previous : undefined);
		setState(previous => ({ ...previous, active: index }));
	}
	function chooseLayout(layout: Layout) {
		setDraft(undefined);
		setSymbolError("");
		setState(previous => ({ ...previous, layout, active: Math.min(previous.active, layout - 1) }));
	}
	function chooseSymbol(symbol: string) {
		if (!/^[A-Z0-9][A-Z0-9.]{0,14}(?:-[A-Z0-9]{2,8})?$/.test(symbol)) {
			setSymbolError("Use a ticker like AAPL or a crypto pair like BTC-USD.");
			return;
		}
		setDraft(undefined);
		setSymbolError("");
		links.changeChart(state.active, { symbol });
	}
	function chooseInterval(interval: Interval) {
		setDraft(undefined);
		links.changeChart(state.active, { interval });
	}
	function chooseSource(source: Source) {
		setDraft(undefined);
		updatePane(state.active, { source });
		if (source === "csv" && !pane.csv.length) void openData();
	}
	function place(index: number, point: Anchor) {
		if (tool === "pan") return;
		let drawing: Drawing;
		if (tool === "level") drawing = { kind: "level", price: point.price };
		else {
			if (!draft || draft.index !== index) { setDraft({ index, start: point }); return; }
			if (Math.abs(draft.start.t - point.t) < 1) return;
			drawing = { kind: "trend", start: draft.start, end: point };
		}
		const key = drawingKey(state.panes[index]);
		setState(previous => ({
			...previous, drawings: { ...previous.drawings, [key]: [...(previous.drawings[key] ?? []), drawing] }
		}));
		setDraft(undefined);
		setTool("pan");
	}
	function undo() {
		const key = drawingKey(pane);
		setState(previous => ({ ...previous, drawings: { ...previous.drawings, [key]: previous.drawings[key].slice(0, -1) } }));
	}
	function changeDrawing(key: string, drawing: Drawing, replacement?: Drawing) {
		setState(previous => {
			const drawings = previous.drawings[key] ?? emptyDrawings;
			if (!drawings.includes(drawing)) return previous;
			const updated = replacement ? drawings.map(item => item === drawing ? replacement : item) : drawings.filter(item => item !== drawing);
			return { ...previous, drawings: { ...previous.drawings, [key]: updated } };
		});
	}
	function chooseTab(tab: StudyTab) {
		setPanel(!panel || tab !== state.tab);
		setState(previous => ({ ...previous, tab }));
	}
	async function openData() {
		dialog.current?.showModal();
		setConnection("Checking local data connection…");
		try {
			const response = await fetch("/api/status");
			if (!response.ok) throw Error("Local server unavailable");
			const result: { stockConfigured: boolean } = await response.json();
			setConnection(result.stockConfigured ? "Alpaca keys configured." : "Coinbase needs no keys. For stocks, configure Alpaca keys or import a CSV.");
		} catch { setConnection("Local market data server unavailable. CSV import and demo charts are available."); }
	}
	async function importCsv(file?: File) {
		if (!file) return;
		const index = state.active;
		try {
			const bars = engine.parseCsv(await file.text());
			setDraft(undefined);
			updatePane(index, { csv: bars, source: "csv" });
			setImportStatus(`Imported ${bars.length.toLocaleString()} candles into ${pane.symbol}.`);
		} catch (error) { setImportStatus(error instanceof Error ? error.message : "Could not read CSV."); }
	}
	async function toggleFullScreen() {
		try {
			if (document.fullscreenElement) await document.exitFullscreen();
			else await document.documentElement.requestFullscreen();
		} catch { setNotice("This browser could not enter full screen."); }
	}
	return <>
		<TopBar
			pane={pane}
			active={state.active}
			layout={state.layout}
			linkMenu={<ChartLinkMenu group={links.group} settings={links.channels}
				onGroup={links.chooseGroup} onChannel={links.chooseChannel} />}
			studyTab={state.tab}
			studyPanelOpen={panel}
			onSymbol={chooseSymbol}
			onInterval={chooseInterval}
			onSource={chooseSource}
			onStudyTab={chooseTab}
			onLayout={chooseLayout}
			onReset={() => setResets(values => values.map((value, i) => i === state.active ? value + 1 : value))}
			onRefresh={() => setRefreshes(values => values.map((value, i) => i === state.active ? value + 1 : value))}
		/>
		<main className="workspace">
			<Sidebar
				tool={tool}
				canUndo={Boolean(state.drawings[drawingKey(pane)]?.length)}
				onUndo={undo}
				onTool={id => { setDraft(undefined); setTool(tool === id ? "pan" : id); }}
			/>
			<section className="board" aria-label="Chart workspace">
				{tool !== "pan" &&
					<p className="drawing-hint" role="status">
						{tool === "level" ? "Click a price to place a horizontal level" : draft ? "Click the endpoint of the trendline" : "Click the starting point of the trendline"}
					</p>}
				<div className="charts" id="charts" data-layout={state.layout}>
					{state.panes.slice(0, state.layout).map((item, index) =>
						<ChartPane
							key={index}
							pane={item}
							index={index}
							active={index === state.active} activate={() => activate(index)} onPoint={anchor => place(index, anchor)}
							onDrawingChange={(drawing, replacement) => changeDrawing(drawingKey(item), drawing, replacement)}
							start={draft?.index === index ? draft.start : undefined}
							drawings={state.drawings[drawingKey(item)] ?? emptyDrawings}
							tool={tool} reset={resets[index]} refresh={refreshes[index]} onTests={recordTests}
							linkedTime={links.linkedTime(index)} linkedRange={links.linkedRange(index)}
							onLinkSignal={signal => links.publish(index, signal)}
						/>)
					}
				</div>
			</section>
			{panel && <Studies key={`${state.active}:${state.tab}`} pane={pane} tab={state.tab} tests={tests[state.active] ?? []}
				close={() => setPanel(false)} change={studies => updatePane(state.active, { [state.tab]: studies })} />}
		</main>
		{(symbolError || notice) && <p className="workspace-notice" role="status">{symbolError || notice}</p>}
		<dialog ref={dialog} id="data-dialog">
			<form method="dialog" className="dialog-title">
				<h2>Market data</h2>
				<button aria-label="Close">×</button>
			</form>
			<p>Coinbase provides live crypto trades and historical candles. Alpaca provides delayed U.S. stock history using keys set on your local server. Demo candles are simulated.</p>
			<p role="status">{connection}</p>
			<p>Import OHLCV candles into the active chart. CSV headers:
				<code>time,open,high,low,close,volume</code>.
				Use YYYY-MM-DD dates or ISO timestamps.
			</p>
			<label className="file-label">
				Import CSV into active chart
				<input type="file" accept=".csv,text/csv" onChange={event => {
					void importCsv(event.target.files?.[0]);
					event.target.value = "";
				}} />
			</label>
			<p role="status">{importStatus}</p>
			<p><a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™</a><br />
				Copyright © 2025 TradingView, Inc.</p>
		</dialog>
	</>;
}

function App() {
	const rawTabs = useStored(workspaceTabsKey);
	const state = useMemo(() => readWorkspaceTabs(rawTabs), [rawTabs]);
	const [error, setError] = useState("");
	const desktop = window.desktopWorkspaces;
	const detachedId = desktop ? new URLSearchParams(location.search).get("workspace") : null;
	const [windows, setWindows] = useState<DesktopWindows>();
	const record = useCallback((update: (previous: Tabs) => Tabs) => {
		void serializeWorkspaceEdits(() => {
			const previous = readWorkspaceTabs(getStored(workspaceTabsKey));
			const next = update(previous);
			if (next === previous) return;
			if (!setStored(workspaceTabsKey, next)) {
				setError("Workspace tabs could not be saved.");
				return;
			}
			for (const tab of previous.tabs) {
				if (!next.tabs.some(remaining => remaining.id === tab.id)) removeStored(workspaceKey(tab.id));
			}
		}).catch(() => setError("Workspace tabs could not be saved."));
	}, []);

	useEffect(() => {
		if (!desktop || detachedId) return;
		let active = true;
		let updated = false;
		const stop = desktop.onChange(next => {
			updated = true;
			setWindows(next);
			const docked = next.docked;
			if (docked) record(previous => previous.tabs.some(tab => tab.id === docked)
				? { ...previous, active: docked } : previous);
		});
		void desktop.getWindows().then(next => {
			if (active && !updated) setWindows(next);
		}).catch(() => { if (active) setError("Workspace windows could not be loaded."); });
		return () => { active = false; stop(); };
	}, [desktop, detachedId, record]);

	function runDesktop(action: () => Promise<boolean>, message: string, ignoreRejected = false) {
		void serializeWorkspaceEdits(() => {}).then(action)
			.then(done => { if (!done && !ignoreRejected) setError(message); }).catch(() => setError(message));
	}
	if (detachedId && desktop) {
		const tab = state.tabs.find(item => item.id === detachedId);
		return <>
			<DetachedWorkspaceBar tab={tab ?? { id: detachedId, name: "Workspace" }} onDock={atCursor =>
				runDesktop(() => desktop.dock(detachedId, atCursor), "The workspace could not be docked.", atCursor)} />
			{error && <p className="workspace-notice" role="status">{error}</p>}
			{tab ? <div className="workspace-content"><WorkspaceView key={tab.id} id={tab.id} /></div>
				: <p className="empty-workspace" role="status">This workspace is missing from local storage.</p>}
		</>;
	}
	if (desktop && !windows) return <p className="empty-workspace" role="status">{error || "Loading workspaces…"}</p>;
	const detached = windows?.detached ?? [];
	const visible = dockedWorkspaceTabs(state, detached);
	return <>
		<WorkspaceTabs state={visible} detached={state.tabs.filter(tab => detached.includes(tab.id))}
			canClose={state.tabs.length > 1}
			onSelect={id => record(previous => ({ ...previous, active: id }))}
			onAdd={() => record(previous => addWorkspaceTab(previous, crypto.randomUUID()))}
			onRename={(id, name) => record(previous => renameWorkspaceTab(previous, id, name))}
			onClose={id => record(previous => closeWorkspaceTab(previous, id))}
			onReorder={(from, before) => record(previous => moveWorkspaceTab(previous, from, before))}
			onDetach={desktop ? (id, atCursor) => runDesktop(() => desktop.detach(id, atCursor), "The workspace could not be opened in a new window.", atCursor) : undefined}
			onDock={desktop ? id => runDesktop(() => desktop.dock(id, false), "The workspace could not be docked.") : undefined}
			onFocus={id => { if (desktop) runDesktop(() => desktop.focus(id), "The workspace window could not be focused."); }} />
		{error && <p className="workspace-notice" role="status">{error}</p>}
		{visible.active ? <div className="workspace-content" id="workspace-content" role="tabpanel" aria-labelledby={`tab-${visible.active}`}>
			<WorkspaceView key={visible.active} id={visible.active} />
		</div> : <p className="empty-workspace">All workspaces are open in separate windows.</p>}
	</>;
}

const root = document.querySelector("#root");
if (root) createRoot(root).render(<App />);
