import type { ReactNode } from "react";
import type { Tool } from "../model";

const tools: Array<[Tool, string, string]> = [
  ["pan", "Pan chart", "Pan chart"],
  ["trend", "Trendline", "Trendline (choose two points)"],
  ["level", "Horizontal level", "Horizontal level (Ctrl+J)"]
];

const toolIcons: Partial<Record<Tool, ReactNode>> = {
  pan: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M12.5 2v8m0 5v8M2 12.5h8m5 0h8" />
  </svg>,
  trend: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="m6 18 12-12" />
    <circle cx="4.5" cy="19.5" r="1.75" />
    <circle cx="19.5" cy="4.5" r="1.75" />
  </svg>
};

export function Sidebar({ tool, canUndo, onTool, onUndo }: {
  tool: Tool;
  canUndo: boolean;
  onTool(tool: Tool): void;
  onUndo(): void;
}) {
  return <nav className="drawing-tools" aria-label="Drawing tools">
    {tools.map(([id, label, title]) => 
      <button key={id} 
          type="button" 
          data-draw={id} 
          aria-label={label} 
          title={title}
          aria-pressed={tool === id} onClick={() => onTool(id)}
          aria-keyshortcuts={id === "level" 
                                  ? "Control+J" 
                                  : undefined} >
        {toolIcons[id] ?? <span className={`draw-icon icon-${id}`} aria-hidden="true" />}
      </button>
    )}
    <button type="button" id="undo-drawing" aria-label="Undo last drawing" title="Undo last drawing" disabled={!canUndo} onClick={onUndo}>
      <span className="draw-icon icon-undo" aria-hidden="true" />
    </button>
  </nav>;
}
