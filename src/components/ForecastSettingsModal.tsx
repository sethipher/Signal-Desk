import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ForecastSettings } from "../model";

interface Props {
  open: boolean;
  settings: ForecastSettings;
  onApply(next: ForecastSettings): void;
  onClose(): void;
}

export function ForecastSettingsModal({ open, settings, onApply, onClose }: Props) {
  const [draft, setDraft] = useState<ForecastSettings>(settings);

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[520px]">
        <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Kronos Forecast</DialogTitle>
            <DialogDescription>
              Configure how the forecast displays on the chart.
            </DialogDescription>
          </DialogHeader>

          <section className="flex flex-col gap-3" aria-label="Chart Display">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
              Chart Display
            </h3>
            <label className="flex items-start gap-3 rounded-lg border border-border bg-background/60 px-3 py-2.5 cursor-pointer hover:border-muted-foreground">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-study-2"
                checked={draft.showOverlay}
                onChange={event =>
                  setDraft(current => ({
                    ...current,
                    showOverlay: event.target.checked,
                  }))
                }
              />
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-foreground">
                  Show forecast overlay
                </span>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Shade the forecast horizon, top accent bar, and boundary divider on the chart.
                </p>
              </div>
            </label>
          </section>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Apply</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
