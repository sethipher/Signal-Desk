import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawingTool, drawingToolEntries, drawingTools } from "@/features/drawings/registry";
import { parseCsv } from "@/features/market/bars";
import { runBacktests } from "@/features/backtesting/simulation";
import type { StrategyResult } from "@/features/backtesting/simulation";
import { Chart } from "./components/chart/Chart";
import { Studies } from "./Studies";
import { AppSettingsModal } from "./components/AppSettingsModal";
import { SettingsModal } from "./components/SettingsModal";
import type { SettingsSchema } from "./components/SettingsModal";
import { RightSidebar } from "./components/RightSidebar";
import { Sidebar } from "./components/SideBar";
import { SymbolPicker } from "./components/SymbolPicker";
import { TopBar } from "./components/TopBar";
import { useMarket } from "@/features/market/useMarket";
import { buildIndicatorSettings } from "@/features/indicators/settings";
import { useForecast } from "@/features/forecast/useForecast";
import { buildForecastSettings } from "@/features/forecast/settings";
import type { ForecastSettings } from "@/features/forecast/config";
import { drawingKey, emptyDrawings, loadWorkspace, storageKey, supportsSecondInterval, symbolPattern } from "./model";
import type { Anchor, Drawing, Interval, Layout, Pane, Source, Study, StudyTab, Tool } from "./model";
import { TitleBar } from "./components/TitleBar.js";
import { ToastProvider } from "./state/ToastProvider.js";
import { AppStateProvider } from "./state/AppStateProvider.js";
import { TooltipProvider } from "@/components/ui/tooltip";

function ChartPane(
	{
		pane,
		index,
		active,
		layout,
		activate,
		onPlaceDrawing,
		onDrawingHint,
		onCursorAnchor,
		onDrawingChange,
		onOpenDrawingSettings,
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
		layout: Layout;
		activate(): void;
		onPlaceDrawing(drawing: Drawing): void;
		onDrawingHint(hint?: string): void;
		onCursorAnchor(anchor: Anchor | null): void;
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
	const { session, data } = useMarket(pane, refresh);
	const { current: forecast, barsSince: forecastBarsSince, disabledReason, visible: forecastVisible, run, clear, toggleVisible } = useForecast(pane, session, data.bars, forecastSettings);
	const tests = useMemo(() => runBacktests(data.bars, pane.strategies), [data.bars, pane.strategies]);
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
				bars={data.bars}
				market={session}
				historyReady={data.historyReady}
				active={active}
				layout={layout}
				indicators={pane.indicators}
				tests={tests}
				reset={reset}
				tool={tool}
				drawings={drawings}
				onPlaceDrawing={onPlaceDrawing}
				onDrawingHint={onDrawingHint}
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
				onRunForecast={run}
				onClearForecast={clear}
				onToggleForecastVisible={toggleVisible}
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
	const [symbolPickerOpen, setSymbolPickerOpen] = useState(false);
	const [appSettingsOpen, setAppSettingsOpen] = useState(false);
	const [settingsTarget, setSettingsTarget] = useState<SettingsTarget | null>(null);
	const [tool, setTool] = useState<Tool>("pan");
	const [drawingHint, setDrawingHint] = useState<{ index: number; text: string }>();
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
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
				if (appSettingsOpen || settingsTarget) return;
				event.preventDefault();
				setSymbolPickerOpen(open => !open);
				return;
			}
			if (dialog.current?.open || appSettingsOpen || settingsTarget || panel || symbolPickerOpen) return;
			const shortcut = drawingToolEntries.find(([, definition]) => definition.shortcut?.matches(event));
			if (!shortcut) return;
			const [id, definition] = shortcut;
			if (id !== "pan") {
				event.preventDefault();
				if (event.repeat) return;
			}
			const hovered = hoveredAnchor.current;
			const drawing = hovered && definition.placeAtCursor?.(hovered.anchor);
			if (hovered && drawing) {
				setState(previous => {
					const targetPane = previous.panes[hovered.index];
					if (!targetPane) return previous;
					const key = drawingKey(targetPane);
					return {
						...previous,
						active: hovered.index,
						drawings: { ...previous.drawings, [key]: [...(previous.drawings[key] ?? []), drawing] }
					};
				});
				setTool("pan");
			} else {
				setTool(id);
			}
		};
		document.addEventListener("keydown", key, true);
		return () => {
			document.removeEventListener("keydown", key, true);
		};
	}, [appSettingsOpen, settingsTarget, panel, symbolPickerOpen]);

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
		setState(previous => ({ ...previous, active: index }));
	}
	function chooseLayout(layout: Layout) {
		setSymbolError("");
		setState(previous => ({ ...previous, layout, active: Math.min(previous.active, layout - 1) }));
	}
	function chooseSymbol(raw: string, options?: { source?: Source }) {
		const symbol = raw.trim().toUpperCase();
		if (!symbolPattern.test(symbol)) {
			setSymbolError("Use a ticker like AAPL or a crypto pair like BTC-USD.");
			return;
		}
		setSymbolError("");
		setState(previous => {
			const current = previous.panes[previous.active];
			const nextSource = options?.source ?? (current.source === "csv" && symbol !== current.symbol ? "demo" : current.source);
			const recentSymbols = [symbol, ...previous.recentSymbols.filter(item => item !== symbol)].slice(0, 10);
			return {
				...previous,
				recentSymbols,
				panes: previous.panes.map((item, i) => {
					if (i !== previous.active) return item;
					const next = { ...item, symbol, source: nextSource };
					if (next.interval === "1s" && next.source === "market" && !supportsSecondInterval(next.symbol, next.source)) {
						next.interval = "1m";
					}
					return next;
				})
			};
		});
	}
	function toggleFavorite(symbol: string) {
		setState(previous => {
			const exists = previous.favorites.includes(symbol);
			return {
				...previous,
				favorites: exists
					? previous.favorites.filter(item => item !== symbol)
					: [symbol, ...previous.favorites]
			};
		});
	}
	function chooseInterval(interval: Interval) {
		updatePane(state.active, { interval });
	}
	function chooseSource(source: Source) {
		updatePane(state.active, { source });
		if (source === "csv" && !pane.csv.length) void openData();
	}
	function place(index: number, drawing: Drawing) {
		const key = drawingKey(state.panes[index]);
		setState(previous => ({
			...previous, drawings: { ...previous.drawings, [key]: [...(previous.drawings[key] ?? []), drawing] }
		}));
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
			const bars = parseCsv(await file.text());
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
					if (!drawing) return null;
					return drawingTool(drawing.kind)?.settings?.(
						`drawing:${settingsTarget.key}:${drawings.indexOf(drawing)}`,
						drawing,
						updated => changeDrawing(settingsTarget.key, drawing, updated)
					) ?? null;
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
				onOpenSymbolPicker={() => setSymbolPickerOpen(true)}
				onInterval={chooseInterval}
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
					onTool={id => setTool(tool === id ? "pan" : id)}
				/>
				<main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

					<section className="flex min-h-0 min-w-0 flex-1 overflow-hidden" aria-label="Chart workspace">
						{tool !== "pan" &&
							<p className="drawing-hint" role="status">
								{drawingHint?.index === state.active ? drawingHint.text : drawingTools[tool]?.hint?.()}
							</p>}
						<div className="charts" id="charts" data-layout={state.layout}>
							{state.panes.slice(0, state.layout).map((item, index) =>
								<ChartPane
									key={index}
									layout={state.layout}
									pane={item}
									index={index}
									active={index === state.active} activate={() => activate(index)} onPlaceDrawing={drawing => place(index, drawing)}
									onDrawingHint={text => setDrawingHint(previous => text ? { index, text } : previous?.index === index ? undefined : previous)}
									onCursorAnchor={anchor => {
										if (anchor) hoveredAnchor.current = { index, anchor };
										else if (hoveredAnchor.current?.index === index) hoveredAnchor.current = null;
									}}
									onDrawingChange={(drawing, replacement) => changeDrawing(drawingKey(item), drawing, replacement)}
									onOpenDrawingSettings={drawing => {
										activate(index);
										setSettingsTarget({ kind: "drawing", key: drawingKey(item), drawing });
									}}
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
				<SymbolPicker
					open={symbolPickerOpen}
					currentSymbol={pane.symbol}
					activePaneIndex={state.active}
					favorites={state.favorites}
					recentSymbols={state.recentSymbols}
					onClose={() => setSymbolPickerOpen(false)}
					onSelect={chooseSymbol}
					onToggleFavorite={toggleFavorite}
				/>
			</div>
		</div>
	);
}