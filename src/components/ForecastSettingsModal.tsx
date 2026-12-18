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
      className="forecast-modal"
      aria-labelledby="forecast-settings-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <form className="forecast-modal-form" onSubmit={handleSubmit}>
        <header className="forecast-modal-head">
          <h2 id="forecast-settings-title">Kronos Forecast</h2>
          <button
            type="button"
            className="forecast-modal-close"
            aria-label="Close forecast settings"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="forecast-modal-body">
          <section className="forecast-settings-section" aria-label="Chart Display">
            <h3 className="forecast-section-title">Chart Display</h3>
            <label className="forecast-option">
              <input
                type="checkbox"
                checked={draft.showOverlay}
                onChange={event => setDraft(current => ({ ...current, showOverlay: event.target.checked }))}
              />
              <div>
                <span className="forecast-option-title">Show forecast overlay</span>
                <p className="forecast-option-desc">
                  Shade the forecast horizon, top accent bar, and boundary divider on the chart.
                </p>
              </div>
            </label>
          </section>
        </div>

        <footer className="forecast-modal-foot">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary">Apply</button>
        </footer>
      </form>
    </dialog>
  );
}
