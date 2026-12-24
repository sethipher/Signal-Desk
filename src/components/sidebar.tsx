import { Fragment } from "react";
import type { ReactNode } from "react";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Tool } from "../model";

interface ToolItem {
  id: Tool;
  label: string;
  description: string;
  shortcut?: string[];
  ariaShortcuts?: string;
}

const tools: ToolItem[] = [
  {
    id: "pan",
    label: "Pan chart",
    description: "Pan chart",
    shortcut: ["Esc"],
    ariaShortcuts: "Escape",
  },
  {
    id: "trend",
    label: "Trendline",
    description: "Trendline (choose two points)",
  },
  {
    id: "level",
    label: "Horizontal level",
    description: "Horizontal level",
    shortcut: ["Ctrl", "J"],
    ariaShortcuts: "Control+J",
  },
];

const toolIcons: Partial<Record<Tool, ReactNode>> = {
  pan: (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M12.5 2v8m0 5v8M2 12.5h8m5 0h8" />
    </svg>
  ),
  trend: (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="m6 18 12-12" />
      <circle cx="4.5" cy="19.5" r="1.75" />
      <circle cx="19.5" cy="4.5" r="1.75" />
    </svg>
  ),
};

export function Sidebar({
  tool,
  canUndo,
  onTool,
  onUndo,
}: {
  tool: Tool;
  canUndo: boolean;
  onTool(tool: Tool): void;
  onUndo(): void;
}) {
  return (
    <nav className="drawing-tools min-w-[48px]" aria-label="Drawing tools">
      {tools.map(({ id, label, description, shortcut, ariaShortcuts }) => (
        <Tooltip key={id}>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-draw={id}
                aria-label={label}
                aria-pressed={tool === id}
                aria-keyshortcuts={ariaShortcuts}
                onClick={() => onTool(id)}
              >
                {toolIcons[id] ?? <span className={`draw-icon icon-${id}`} aria-hidden="true" />}
              </button>
            }
          />
          <TooltipContent side="right">
            <span>{description}</span>
            {shortcut && (
              <KbdGroup>
                {shortcut.map((key, index) => (
                  <Fragment key={key}>
                    {index > 0 && (
                      <span className="text-muted-foreground" aria-hidden="true">
                        +
                      </span>
                    )}
                    <Kbd>{key}</Kbd>
                  </Fragment>
                ))}
              </KbdGroup>
            )}
          </TooltipContent>
        </Tooltip>
      ))}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              id="undo-drawing"
              aria-label="Undo last drawing"
              disabled={!canUndo}
              onClick={onUndo}
            >
              <span className="draw-icon icon-undo" aria-hidden="true" />
            </button>
          }
        />
        <TooltipContent side="right">Undo last drawing</TooltipContent>
      </Tooltip>
    </nav>
  );
}
