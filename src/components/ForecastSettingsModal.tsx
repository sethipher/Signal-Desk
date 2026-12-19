import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { ForecastSettings } from "../model";

interface Props {
  open: boolean;
  settings: ForecastSettings;
  onApply(next: ForecastSettings): void;
  onClose(): void;
}

export function ForecastSettingsModal({ open, settings, onApply, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ForecastSettings>(settings);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setDraft(settings);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, settings]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 m-auto w-[min(560px,calc(100vw-32px))] h-[min(460px,calc(100vh-48px))] max-w-none max-h-none p-0 rounded-[8px] border border-rule bg-surface text-ink shadow-[0_20px_56px_#000a] overflow-hidden open:flex open:flex-col"
      aria-labelledby="forecast-settings-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <form className="flex flex-col flex-1 min-h-0" onSubmit={handleSubmit}>
        <header className="flex items-center justify-between gap-3 px-[18px] py-[14px] border-b border-rule">
          <h2 id="forecast-settings-title" className="text-base font-semibold">Kronos Forecast</h2>
          <button
            type="button"
            className="grid place-items-center w-[30px] min-h-[30px] p-0 border border-transparent bg-transparent text-muted hover:text-ink hover:bg-raised"
            aria-label="Close forecast settings"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-[18px] py-5">
          <section className="grid gap-[14px]" aria-label="Chart Display">
            <h3 className="text-xs font-semibold tracking-[0.06em] uppercase text-muted">Chart Display</h3>
            <label className="flex items-start gap-3 px-3 py-[10px] border border-rule rounded-[6px] bg-chart cursor-pointer hover:border-muted">
              <input
                type="checkbox"
                className="w-4 h-4 mx-0 mb-0 mt-[2px] accent-study-2 cursor-pointer shrink-0"
                checked={draft.showOverlay}
                onChange={event => setDraft(current => ({ ...current, showOverlay: event.target.checked }))}
              />
              <div>
                <span className="block text-[0.9rem] font-medium text-ink">Show forecast overlay</span>
                <p className="mt-1 text-[0.813rem] leading-[1.4] text-muted">
                  Shade the forecast horizon, top accent bar, and boundary divider on the chart.
                </p>
              </div>
            </label>
          </section>
        </div>

        <footer className="flex items-center justify-end gap-2 px-[18px] py-[14px] border-t border-rule bg-surface">
          <button type="button" className="min-w-[84px]" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary min-w-[84px]">Apply</button>
        </footer>
      </form>
    </dialog>
  );
}
