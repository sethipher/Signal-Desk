import { Fragment } from "react";
import { drawingToolEntries } from "@/features/drawings/registry";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Tool } from "../model";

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
    <nav className="drawing-tools w-12 shrink-0" aria-label="Drawing tools">
      {drawingToolEntries.map(([id, { label, description, shortcut, icon }]) => (
        <Tooltip key={id}>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-draw={id}
                aria-label={label}
                aria-pressed={tool === id}
                aria-keyshortcuts={shortcut?.aria}
                onClick={() => onTool(id)}
              >
                {icon ?? <span className={`draw-icon icon-${id}`} aria-hidden="true" />}
              </button>
            }
          />
          <TooltipContent side="right">
            <span>{description}</span>
            {shortcut && (
              <KbdGroup>
                {shortcut.keys.map((key, index) => (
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
