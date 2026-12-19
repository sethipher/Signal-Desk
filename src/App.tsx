import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import engine from "../engine.js";
import { PriceChart } from "./PriceChart";
import { Studies } from "./Studies";
import { ForecastSettingsModal } from "./components/ForecastSettingsModal";
import { ForecastToolbar } from "./components/ForecastToolbar";
import { IndicatorLegend } from "./components/IndicatorLegend";
import { Sidebar } from "./components/SideBar";
import { TopBar } from "./components/TopBar";
import { useMarket } from "./useMarket";
import { useForecast } from "./useForecast";
import { drawingKey, emptyDrawings, formatPrice, loadWorkspace, storageKey, supportsSecondInterval } from "./model";
import type { Anchor, Drawing, ForecastSettings, Interval, Layout, Pane, Source, StrategyResult, StudyTab, Tool } from "./model";
import type { Bar } from "@shared/types";
import { TitleBar } from "./components/TitleBar.js";
import { ToastProvider } from "./state/ToastProvider.js";
import { AppStateProvider } from "./state/AppStateProvider.js";

const priceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const secondPriceDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const quantity = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function ChartPane(
	{
		pane,
		index,
		active,
		activate,
		onPoint,
		onDrawingChange,
		start,
		drawings,
		tool,
		reset,
		refresh,
		onTests,
		showForecastOverlay,
		onOpenForecastSettings,
		onToggleIndicator,
		onRemoveIndicator,
		onOpenIndicatorSettings
	}: {
		pane: Pane;
		index: number;
		active: boolean;
		activate(): void;
		onPoint(anchor: Anchor): void;
		start?: Anchor;
		onDrawingChange(drawing: Drawing, replacement?: Drawing): void;
		drawings: Drawing[];
		tool: Tool;
		reset: number;
		refresh: number;
		onTests(index: number, tests: StrategyResult[]): void;
		showForecastOverlay: boolean;
		onOpenForecastSettings(): void;
		onToggleIndicator(indicatorIndex: number): void;
		onRemoveIndicator(indicatorIndex: number): void;
		onOpenIndicatorSettings(): void;
	}) {
	const data = useMarket(pane, refresh);
	const [hover, setHover] = useState<Bar | null>(null);
	const [forecastVisible, setForecastVisible] = useState(true);
	const dataset = `${pane.symbol}:${pane.interval}:${pane.source}:${refresh}`;
	const { current: forecast, disabledReason, run, clear } = useForecast(pane, dataset, data.bars);
	useEffect(() => setHover(null), [dataset, reset]);
	useEffect(() => {
		if (!forecast) setForecastVisible(true);
	}, [forecast]);
	const tests = useMemo(() => data.bars.length ? pane.strategies.map(study => engine.backtest(data.bars, study)) : [], [data.bars, pane.strategies]);
	useEffect(() => onTests(index, tests), [onTests, index, tests]);
	const latest = data.forming ?? data.bars.at(-1);
	const bar = hover ?? latest;
	const barTag = !bar
		? ""
		: data.forming?.t === bar.t
			? " (forming)"
			: forecast?.status === "ready" && forecastVisible && forecast.result.bars.some(item => item.t === bar.t)
				? " (forecast)"
				: "";
	return (
		<article className={`pane${active ? " active" : ""}`} aria-label={`Chart ${index + 1}`} onPointerDownCapture={activate}>

			<div className="chart-title">
				<h3>{pane.symbol}</h3>
				{latest && <strong>{formatPrice(latest.c)}</strong>}
				<span className="market-state" data-live={data.live}>{data.mode}</span>
				{active && <button type="button" disabled={Boolean(disabledReason) || forecast?.status === "running"}
					title={disabledReason} onClick={forecast?.status === "ready" ? () => { clear(); setForecastVisible(true); } : () => { setForecastVisible(true); void run(); }}>
					{forecast?.status === "ready" ? "Clear forecast" : "Forecast"}
				</button>}
			</div>

			<div className="readout">
				{bar &&
					<>
						{
							(pane.interval === "1s" ? secondPriceDate : priceDate).format(bar.t)
						} UTC{barTag} | O {formatPrice(bar.o)} H {formatPrice(bar.h)} L {formatPrice(bar.l)} C {formatPrice(bar.c)} V {quantity.format(bar.v)}
					</>
				}
			</div>

			{data.feedback &&
				<div className="chart-feedback" role="status">
					{data.feedback}
				</div>
			}

			<PriceChart
				symbol={pane.symbol}
				interval={pane.interval}
				dataset={dataset}
				bars={data.bars}
				forming={data.forming}
				historyReady={data.historyReady}
				active={active}
				indicators={pane.indicators}
				tests={tests}
				reset={reset}
				tool={tool}
				start={start}
				drawings={drawings}
				onPoint={onPoint}
				onHover={setHover}
				onDrawingChange={onDrawingChange}
				loadOlder={data.loadOlder}
				historyStatus={data.historyStatus}
				historyError={data.historyError}
				forecast={forecast?.status === "ready" ? forecast.result : undefined}
				forecastVisible={forecastVisible}
				showForecastOverlay={showForecastOverlay}
				legend={
					<>
						{forecast && (
							<ForecastToolbar
								forecast={forecast}
								visible={forecastVisible}
								onToggleVisible={() => setForecastVisible(current => !current)}
								onOpenSettings={onOpenForecastSettings}
							/>
						)}
						<IndicatorLegend
							indicators={pane.indicators}
							onToggle={onToggleIndicator}
							onRemove={onRemoveIndicator}
							onOpenSettings={onOpenIndicatorSettings}
						/>
					</>
				}
			/>
		</article>
	);
}



export default function App() {
	return (
		<ToastProvider>
			<AppStateProvider>
				<Shell />
			</AppStateProvider>
		</ToastProvider>
	);
}


function Shell() {
	const [state, setState] = useState(loadWorkspace);
	const [panel, setPanel] = useState(false);
	const [forecastSettingsOpen, setForecastSettingsOpen] = useState(false);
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
	const recordTests = useCallback((index: number, results: StrategyResult[]) => {
		setTests(current => ({ ...current, [index]: results }));
	}, []);

	useEffect(() => {
		try { localStorage.setItem(storageKey, JSON.stringify(state)); }
		catch { setNotice("Browser storage unavailable or full."); }
	}, [state]);
	useEffect(() => {
		const key = (event: KeyboardEvent) => {
			if (dialog.current?.open || forecastSettingsOpen) return;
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
	}, [forecastSettingsOpen]);

	function updatePane(index: number, patch: Partial<Pane>) {
		setState(previous => ({
			...previous, panes: previous.panes.map((item, i) => {
				if (i !== index) return item;
				const next = { ...item, ...patch };
				if (next.interval === "1s" && next.source === "market" && !supportsSecondInterval(next.symbol, next.source)) next.interval = "1m";
				return next;
			})
		}));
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
		updatePane(state.active, { symbol, source: pane.source === "csv" && symbol !== pane.symbol ? "demo" : pane.source });
	}
	function chooseInterval(interval: Interval) {
		setDraft(undefined);
		updatePane(state.active, { interval });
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
	function openIndicatorSettings(index: number) {
		activate(index);
		setPanel(true);
		setState(previous => ({ ...previous, tab: "indicators" }));
	}
	function toggleIndicator(index: number, indicatorIndex: number) {
		setState(previous => ({
			...previous,
			panes: previous.panes.map((item, i) => i !== index ? item : {
				...item,
				indicators: item.indicators.map((study, j) => j !== indicatorIndex ? study : {
					...study,
					hidden: !study.hidden
				})
			})
		}));
	}
	function removeIndicator(index: number, indicatorIndex: number) {
		setState(previous => ({
			...previous,
			panes: previous.panes.map((item, i) => i !== index ? item : {
				...item,
				indicators: item.indicators.filter((_, j) => j !== indicatorIndex)
			})
		}));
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

	return (
		<div className="flex h-full w-full flex-col">
			<TitleBar />
			<TopBar
				pane={pane}
				active={state.active}
				layout={state.layout}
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
			<div className="relative flex h-[calc(100%-2.25rem)] w-full">
				<Sidebar
					tool={tool}
					canUndo={Boolean(state.drawings[drawingKey(pane)]?.length)}
					onUndo={undo}
					onTool={id => { setDraft(undefined); setTool(tool === id ? "pan" : id); }}
				/>
				<main className="relative flex flex-1 flex-col overflow-hidden">

					<section className="flex flex-1 overflow-hidden" aria-label="Chart workspace">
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
									showForecastOverlay={state.forecast.showOverlay}
									onOpenForecastSettings={() => setForecastSettingsOpen(true)}
									onToggleIndicator={indicatorIndex => toggleIndicator(index, indicatorIndex)}
									onRemoveIndicator={indicatorIndex => removeIndicator(index, indicatorIndex)}
									onOpenIndicatorSettings={() => openIndicatorSettings(index)}
								/>)
							}
						</div>
					</section>
					{panel && <Studies key={`${state.active}:${state.tab}`} pane={pane} tab={state.tab} tests={tests[state.active] ?? []}
						close={() => setPanel(false)} change={studies => updatePane(state.active, { [state.tab]: studies })} />}
				</main>
				{(symbolError || notice) && <p className="workspace-notice" role="status">{symbolError || notice}</p>}
				<ForecastSettingsModal
					open={forecastSettingsOpen}
					settings={state.forecast}
					onApply={(forecast: ForecastSettings) => setState(previous => ({ ...previous, forecast }))}
					onClose={() => setForecastSettingsOpen(false)}
				/>
			</div>
		</div>
	);
}