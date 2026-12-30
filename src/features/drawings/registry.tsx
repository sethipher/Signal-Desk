import type { DrawingTool, DrawingToolOptions, Tool } from "./types";
import { trendTool } from "./trend";
import { levelTool } from "./level";

export const drawingTools: { readonly pan: DrawingToolOptions } & Readonly<Record<Exclude<Tool, "pan">, DrawingTool>> = {
  pan: {
    label: "Pan chart",
    description: "Pan chart",
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M12.5 2v8m0 5v8M2 12.5h8m5 0h8" />
      </svg>
    ),
    shortcut: { keys: ["Esc"], aria: "Escape", matches: event => event.key === "Escape" }
  },
  trend: trendTool,
  level: levelTool,
};

export const drawingToolEntries = Object.entries(drawingTools) as [Tool, DrawingToolOptions][];
export const drawingTool = (kind: Exclude<Tool, "pan">) => drawingTools[kind];
