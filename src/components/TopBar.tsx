import { intervals } from "@/features/market/bars";
import { supportsSecondInterval } from "../model.js";
import type { Interval, Layout, Pane, Source, StudyTab } from "../model.js";

const cryptoMarkets = ["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD"];
const suggestions = [...cryptoMarkets, "AAPL", "SPY", "NVDA"];
const chartLayouts: Array<[Layout, string, string]> = [
	[1, "Single chart", "one"], [2, "Split charts", "two"], [4, "Quad charts", "four"]
];

interface Props {
	pane: Pane;
	active: number;
	layout: Layout;
	studyTab: StudyTab;
	studyPanelOpen: boolean;
	onSymbol(symbol: string): void;
	onInterval(interval: Interval): void;
	onSource(source: Source): void;
	onReset(): void;
	onRefresh(): void;
	onStudyTab(tab: StudyTab): void;
	onLayout(layout: Layout): void;
}

export function TopBar({ pane, active, layout, studyTab, studyPanelOpen, onSymbol, onInterval, onSource,
	onReset, onRefresh, onStudyTab, onLayout }: Props) {
	return (
		<header className="flex shrink-0 items-center justify-between flex-wrap gap-2 py-2 px-3 border-b border-rule">
			<div className="flex gap-4">
				{/* <div className="flex items-center gap-2 pr-3 border-r border-rule">
					<span className="brand-mark" aria-hidden="true">
						<i /><i /><i /><i />
					</span>
					<h1 className="font-[0.875rem]">Signal Desk</h1>
				</div> */}
				<div id="chart-controls" className="flex items-center flex-wrap gap-1" aria-label="Active chart controls">
					{/* <form
					className="ticker-form" 
					key={`${active}:${pane.symbol}`} 
					onSubmit={event => {
						event.preventDefault();
						const symbol = String(new FormData(event.currentTarget).get("symbol")).trim().toUpperCase();
						onSymbol(cryptoMarkets.find(market => market === `${symbol}-USD`) ?? symbol);
					}}
				>
					<input type="text" name="symbol" aria-label={`Ticker for chart ${active + 1}`} list="known-tickers"
						defaultValue={pane.symbol} maxLength={24} spellCheck={false} required />
					<button>Go</button>
				</form> */}
					<datalist id="known-tickers">
						{suggestions.map(symbol => <option key={symbol} value={symbol} />)}
					</datalist>
					<select
						aria-label="Crypto markets"
						value={cryptoMarkets.includes(pane.symbol) ? pane.symbol : ""}
						onChange={event => onSymbol(event.target.value)}
					>
						<option value="" disabled>Crypto markets</option>
						{cryptoMarkets.map(symbol =>
							<option key={symbol} value={symbol}>
								{symbol}
							</option>)
						}
					</select>
					<div className="timeframes" role="group" aria-label="Candle interval">
						{(Object.keys(intervals) as Interval[]).map(interval =>
							<button
								key={interval}
								type="button"
								data-timeframe={interval}
								disabled={pane.source === "csv" || (interval === "1s" && !supportsSecondInterval(pane.symbol, pane.source))}
								aria-pressed={pane.source !== "csv" && pane.interval === interval}
								onClick={() => onInterval(interval)}>
								{interval}
							</button>
						)}
					</div>
					{/* <select aria-label="Data source" value={pane.source} onChange={event => onSource(event.target.value as Source)}>
					<option value="market">Market</option>
					<option value="demo">Demo</option>
					<option value="csv">CSV</option>
				</select> */}
					<button title="Return to the latest candles and reset zoom" onClick={onReset}>
						Reset
					</button>
					{pane.source === "market" && <button onClick={onRefresh}>Refresh</button>}
				</div>
			</div>
			<nav className="flex gap-1" aria-label="Chart studies">
				{(["indicators", "strategies"] as const).map(tab =>
					<button
						key={tab}
						data-tab={tab}
						aria-controls="study-panel"
						aria-expanded={studyPanelOpen && studyTab === tab}
						aria-pressed={studyPanelOpen && studyTab === tab}
						onClick={() => onStudyTab(tab)}
					>
						{tab === "indicators" ? "Indicators" : "Strategies"}
					</button>
				)}
			</nav>
			<nav className="layouts" aria-label="Chart layout">
				{chartLayouts.map(([value, label, icon]) =>
					<button
						key={value}
						data-layout={value}
						title={label}
						aria-label={label}
						aria-pressed={layout === value}
						onClick={() => onLayout(value)}
					>
						<span className={`layout-icon ${icon}`} aria-hidden="true" />
					</button>
				)}
			</nav>
			{/* <button className="ml-auto" onClick={onOpenData}>Market data</button> */}
		</header>
	);
}
