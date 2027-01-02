import { ChevronDown, Search } from "lucide-react";
import { intervals } from "@/features/market/bars";
import { supportsSecondInterval } from "../model.js";
import type { Interval, Layout, Pane, StudyTab } from "../model.js";

const chartLayouts: Array<[Layout, string, string]> = [
	[1, "Single chart", "one"], [2, "Split charts", "two"], [4, "Quad charts", "four"]
];

interface Props {
	pane: Pane;
	active: number;
	layout: Layout;
	studyTab: StudyTab;
	studyPanelOpen: boolean;
	onOpenSymbolPicker(): void;
	onInterval(interval: Interval): void;
	onReset(): void;
	onRefresh(): void;
	onStudyTab(tab: StudyTab): void;
	onLayout(layout: Layout): void;
}

export function TopBar({ pane, active, layout, studyTab, studyPanelOpen, onOpenSymbolPicker, onInterval,
	onReset, onRefresh, onStudyTab, onLayout }: Props) {
	return (
		<header className="flex shrink-0 items-center justify-between flex-wrap gap-2 py-2 px-3 border-b border-rule">
			<div className="flex gap-4">
				<div id="chart-controls" className="flex items-center flex-wrap gap-1" aria-label="Active chart controls">
					<button
						type="button"
						className="inline-flex items-center gap-2 font-numbers font-semibold"
						aria-label={`Search ticker for chart ${active + 1} (Ctrl+K)`}
						title="Search crypto pairs or stock tickers (Ctrl+K)"
						onClick={onOpenSymbolPicker}
					>
						<Search size={13} className="text-muted-foreground" aria-hidden="true" />
						<span>{pane.symbol}</span>
						<ChevronDown size={13} className="text-muted-foreground" aria-hidden="true" />
					</button>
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
