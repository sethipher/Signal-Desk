import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import engine from "@/lib/engine.js";
import { Chart } from "./components/chart/Chart";
import { Studies } from "./Studies";
import { AppSettingsModal } from "./components/AppSettingsModal";
import { SettingsModal, buildForecastSettings, buildIndicatorSettings, buildLevelSettings } from "./components/SettingsModal";
import type { SettingsSchema } from "./components/SettingsModal";
import { RightSidebar } from "./components/RightSidebar";
import { Sidebar } from "./components/SideBar";
import { TopBar } from "./components/TopBar";
import { useMarket } from "./useMarket";
import { useForecast } from "./useForecast";
import { drawingKey, emptyDrawings, loadWorkspace, storageKey, supportsSecondInterval } from "./model";
import type { Anchor, Drawing, ForecastSettings, Interval, Layout, Pane, Source, StrategyResult, Study, StudyTab, Tool } from "./model";
import { TitleBar } from "./components/TitleBar.js";
import { ToastProvider } from "./state/ToastProvider.js";
import { AppStateProvider } from "./state/AppStateProvider.js";
import { TooltipProvider } from "@/components/ui/tooltip";

function ChartPane(
	{
		pane,
		index,
		active,
		activate,
		onPoint,
		onCursorAnchor,
		onDrawingChange,
		onOpenDrawingSettings,
		start,
		drawings,
		tool,
		reset,
		refresh,
		onTests,
		forecastSettings,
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
		onCursorAnchor(anchor: Anchor | null): void;
		start?: Anchor;
		onDrawingChange(drawing: Drawing, replacement?: Drawing): void;
		onOpenDrawingSettings(drawing: Drawing): void;
		drawings: Drawing[];
		tool: Tool;
		reset: number;
		refresh: number;
		onTests(index: number, tests: StrategyResult[]): void;
		forecastSettings: ForecastSettings;
		onOpenForecastSettings(): void;
		onToggleIndicator(indicatorIndex: number): void;
		onRemoveIndicator(indicatorIndex: number): void;
		onOpenIndicatorSettings(indicatorIndex: number): void;
	}) {
	const data = useMarket(pane, refresh);
	const [forecastVisible, setForecastVisible] = useState(true);
	const dataset = `${pane.symbol}:${pane.interval}:${pane.source}:${refresh}`;
	const { current: forecast, barsSince: forecastBarsSince, disabledReason, run, clear } = useForecast(pane, dataset, data.bars, data.forming, forecastSettings);
	useEffect(() => {
		if (!forecast) setForecastVisible(true);
	}, [forecast]);
	const tests = useMemo(() => data.bars.length ? pane.strategies.map(study => engine.backtest(data.bars, study)) : [], [data.bars, pane.strategies]);
	useEffect(() => onTests(index, tests), [onTests, index, tests]);
	return (
		<article 
			className={`pane${active ? " active" : ""} relative isolate`} 
			aria-label={`Chart ${index + 1}`} 
			onPointerDownCapture={activate}
		>
			<Chart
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
				onCursorAnchor={onCursorAnchor}
				onDrawingChange={onDrawingChange}
				onOpenDrawingSettings={onOpenDrawingSettings}
				loadOlder={data.loadOlder}
				historyStatus={data.historyStatus}
				historyError={data.historyError}
				live={data.live}
				mode={data.mode}
				feedback={data.feedback}
				onToggleIndicator={onToggleIndicator}
				onRemoveIndicator={onRemoveIndicator}
				onOpenIndicatorSettings={onOpenIndicatorSettings}
				forecast={forecast}
				forecastBarsSince={forecastBarsSince}
				forecastVisible={forecastVisible}
				forecastDisabledReason={disabledReason}
				showForecastOverlay={forecastSettings.showOverlay}
				showForecastIndicators={forecastSettings.showIndicators}
				onRunForecast={() => { setForecastVisible(true); void run(); }}
				onClearForecast={() => { clear(); setForecastVisible(true); }}
				onToggleForecastVisible={() => setForecastVisible(current => !current)}
				onOpenForecastSettings={onOpenForecastSettings}
			/>
		</article>
	);
}



export default function App() {
	return (
		<TooltipProvider>
			<ToastProvider>
				<AppStateProvider>
					<Shell />
				</AppStateProvider>
			</ToastProvider>
		</TooltipProvider>
	);
}


type SettingsTarget =
	| { kind: "forecast" }
	| { kind: "indicator"; paneIndex: number; indicatorIndex: number }
	| { kind: "drawing"; key: string; drawing: Drawing };

function Shell() {
	const [state, setState] = useState(loadWorkspace);
	const [panel, setPanel] = useState(false);
	const [appSettingsOpen, setAppSettingsOpen] = useState(false);
	const [settingsTarget, setSettingsTarget] = useState<SettingsTarget | null>(null);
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
	const hoveredAnchor = useRef<{ index: number; anchor: Anchor } | null>(null);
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
			if (dialog.current?.open || appSettingsOpen || settingsTarget || panel) return;
			if (!event.ctrlKey && !event.metaKey && event.altKey && !event.shiftKey && event.key.toLowerCase() === "j") {
				event.preventDefault();
				if (event.repeat) return;
				setDraft(undefined);
				const hovered = hoveredAnchor.current;
				if (hovered) {
					setState(previous => {
						const targetPane = previous.panes[hovered.index];
						if (!targetPane) return previous;
						const key = drawingKey(targetPane);
						return {
							...previous,
							active: hovered.index,
							drawings: {
								...previous.drawings,
								[key]: [...(previous.drawings[key] ?? []), { kind: "level", price: hovered.anchor.price }]
							}
						};
					});
					setTool("pan");
				} else {
					setTool("level");
				}
			} else if (event.key === "Escape") {
				setDraft(undefined);
				setTool("pan");
			}
		};
		document.addEventListener("keydown", key, true);
		return () => {
			document.removeEventListener("keydown", key, true);
		};
	}, [appSettingsOpen, settingsTarget, panel]);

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
	function openIndicatorSettings(index: number, indicatorIndex: number) {
		activate(index);
		setSettingsTarget({ kind: "indicator", paneIndex: index, indicatorIndex });
	}
	function updateIndicator(index: number, indicatorIndex: number, updated: Study) {
		setState(previous => ({
			...previous,
			panes: previous.panes.map((item, i) => i !== index ? item : {
				...item,
				indicators: item.indicators.map((study, j) => j !== indicatorIndex ? study : updated)
			})
		}));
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
			const response = await window.signal.market.status();
			if (!response.ok || !response.data) throw Error(response.message ?? "Market data unavailable");
			setConnection(response.data.stockConfigured ? "Alpaca keys configured." : "Coinbase needs no keys. For stocks, add Alpaca keys in Settings or import a CSV.");
		} catch { setConnection("Market data unavailable. CSV import and demo charts are available."); }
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

	const activeSettings: SettingsSchema | null = !settingsTarget
		? null
		: settingsTarget.kind === "forecast"
			? buildForecastSettings(state.forecast, (forecast: ForecastSettings) => setState(previous => ({ ...previous, forecast })))
			: settingsTarget.kind === "drawing"
				? (() => {
					const drawings = state.drawings[settingsTarget.key] ?? emptyDrawings;
					const drawing = drawings.find(item => item === settingsTarget.drawing);
					if (!drawing || drawing.kind !== "level") return null;
					return buildLevelSettings(
						`drawing:${settingsTarget.key}:${drawings.indexOf(drawing)}`,
						drawing,
						updated => changeDrawing(settingsTarget.key, drawing, updated)
					);
				})()
				: (() => {
					const study = state.panes[settingsTarget.paneIndex]?.indicators[settingsTarget.indicatorIndex];
					if (!study) return null;
					return buildIndicatorSettings(
						`indicator:${settingsTarget.paneIndex}:${settingsTarget.indicatorIndex}`,
						study,
						settingsTarget.indicatorIndex,
						updated => updateIndicator(settingsTarget.paneIndex, settingsTarget.indicatorIndex, updated)
					);
				})();

	return (
		<div className="flex h-full w-full flex-col overflow-hidden">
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
			<div className="relative flex min-h-0 flex-1 w-full overflow-hidden">
				<Sidebar
					tool={tool}
					canUndo={Boolean(state.drawings[drawingKey(pane)]?.length)}
					onUndo={undo}
					onTool={id => { setDraft(undefined); setTool(tool === id ? "pan" : id); }}
				/>
				<main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

					<section className="flex min-h-0 min-w-0 flex-1 overflow-hidden" aria-label="Chart workspace">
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
									onCursorAnchor={anchor => {
										if (anchor) hoveredAnchor.current = { index, anchor };
										else if (hoveredAnchor.current?.index === index) hoveredAnchor.current = null;
									}}
									onDrawingChange={(drawing, replacement) => changeDrawing(drawingKey(item), drawing, replacement)}
									onOpenDrawingSettings={drawing => {
										activate(index);
										setSettingsTarget({ kind: "drawing", key: drawingKey(item), drawing });
									}}
									start={draft?.index === index ? draft.start : undefined}
									drawings={state.drawings[drawingKey(item)] ?? emptyDrawings}
									tool={tool} reset={resets[index]} refresh={refreshes[index]} onTests={recordTests}
									forecastSettings={state.forecast}
									onOpenForecastSettings={() => setSettingsTarget({ kind: "forecast" })}
									onToggleIndicator={indicatorIndex => toggleIndicator(index, indicatorIndex)}
									onRemoveIndicator={indicatorIndex => removeIndicator(index, indicatorIndex)}
									onOpenIndicatorSettings={indicatorIndex => openIndicatorSettings(index, indicatorIndex)}
								/>)
							}
						</div>
					</section>
				</main>
				<RightSidebar onOpenSettings={() => setAppSettingsOpen(true)} />
				{(symbolError || notice) && <p className="workspace-notice" role="status">{symbolError || notice}</p>}
				<Studies
					open={panel}
					pane={pane}
					tab={state.tab}
					tests={tests[state.active] ?? []}
					close={() => setPanel(false)}
					change={studies => updatePane(state.active, { [state.tab]: studies })}
				/>
				<AppSettingsModal
					open={appSettingsOpen}
					onClose={() => setAppSettingsOpen(false)}
					onCredentialsChange={() =>
						setRefreshes(values =>
							values.map((value, i) => {
								const target = state.panes[i];
								return target && target.source === "market" && !target.symbol.includes("-")
									? value + 1
									: value;
							})
						)
					}
					onOpenForecastSettings={() => setSettingsTarget({ kind: "forecast" })}
				/>
				<SettingsModal
					settings={activeSettings}
					onClose={() => setSettingsTarget(null)}
				/>
			</div>
		</div>
	);
}