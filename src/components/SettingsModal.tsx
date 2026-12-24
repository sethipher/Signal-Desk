import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Check, Plus, X } from "lucide-react";
import engine from "../../engine.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { isMultiLineIndicator } from "../config/indicators.js";
import { cssColor, defaultForecastSettings, studyToken } from "../model.js";
import type { ForecastSettings, LineThickness, Study } from "../model.js";

const THICKNESS_OPTIONS: LineThickness[] = [1, 2, 3, 4];

export interface LineStyleItem {
  value: number | "";
  color: string;
  width: LineThickness;
  visible: boolean;
}

export type SettingsValue = boolean | number | string | LineStyleItem[];
export type SettingsValues = Record<string, SettingsValue>;

export type SettingsField =
  | {
      key: string;
      kind: "toggle";
      label: string;
      description?: string;
    }
  | {
      key: string;
      kind: "number";
      label: string;
      min: number;
      max: number;
      step?: number;
    }
  | {
      key: string;
      kind: "number-list";
      itemLabel: string;
      min: number;
      max: number;
      step?: number;
      defaultValue: number;
      defaultColor(index: number): string;
    }
  | {
      key: string;
      kind: "style-list";
      itemLabel: string;
    }
  | {
      key: string;
      kind: "select";
      label: string;
      options: Record<string, string>;
    };

export interface SettingsTab {
  id: string;
  label: string;
  fields: SettingsField[];
}

export interface SettingsSchema {
  key: string;
  title: string;
  description: string;
  tabs: SettingsTab[];
  values: SettingsValues;
  defaults?: SettingsValues;
  emptyMessage?: string;
  validate?(values: SettingsValues): string | undefined;
  onApply(values: SettingsValues): void;
}

export function buildForecastSettings(
  settings: ForecastSettings,
  onApply: (next: ForecastSettings) => void
): SettingsSchema {
  return {
    key: "forecast",
    title: "Kronos Forecast",
    description: "Configure how the forecast displays on the chart.",
    tabs: [
      {
        id: "style",
        label: "Style",
        fields: [
          {
            key: "showOverlay",
            kind: "toggle",
            label: "Show forecast overlay",
            description: "Shade the forecast horizon, top accent bar, and boundary divider on the chart.",
          },
        ],
      },
    ],
    values: { showOverlay: settings.showOverlay },
    defaults: { showOverlay: defaultForecastSettings.showOverlay },
    onApply: values => onApply({ showOverlay: Boolean(values.showOverlay) }),
  };
}

export function buildIndicatorSettings(
  key: string,
  study: Study,
  indicatorIndex: number,
  onApply: (next: Study) => void
): SettingsSchema | null {
  const definition = engine.indicators[study.kind];
  if (!definition) return null;

  const isMultiLength = isMultiLineIndicator(study.kind);

  if (isMultiLength && definition.params.length > 0) {
    const param = definition.params[0];
    const defaultValue = typeof param[1] === "number" ? param[1] : 20;
    const min = typeof param[2] === "number" ? param[2] : 1;
    const max = typeof param[3] === "number" ? param[3] : 2000;
    const step = param[4] ?? 1;
    const defaultColor = (lineIndex: number) => cssColor(studyToken(indicatorIndex + lineIndex));
    const lines: LineStyleItem[] = study.params.map((value, lineIndex) => ({
      value: Number(value),
      color: study.colors?.[lineIndex] || defaultColor(lineIndex),
      width: study.widths?.[lineIndex] ?? 1,
      visible: !study.hiddenLines?.[lineIndex],
    }));
    const itemLabel = definition.label ?? definition.name;
    const title = study.params.length > 0 ? `${itemLabel} ${study.params.join(" ")}` : definition.name;

    return {
      key,
      title,
      description: `Configure ${itemLabel} lengths, colors, and line thickness.`,
      tabs: [
        {
          id: "inputs",
          label: "Inputs",
          fields: [
            {
              key: "lines",
              kind: "number-list",
              itemLabel,
              min,
              max,
              step,
              defaultValue,
              defaultColor,
            },
          ],
        },
        {
          id: "style",
          label: "Style",
          fields: [
            {
              key: "lines",
              kind: "style-list",
              itemLabel,
            },
          ],
        },
      ],
      values: { lines },
      defaults: {
        lines: [{ value: defaultValue, color: defaultColor(0), width: 1, visible: true }],
      },
      validate: next => {
        const list = Array.isArray(next.lines) ? next.lines : [];
        if (list.length === 0) return "Add at least one length.";
        if (list.some(item => item.value === "" || !Number.isFinite(Number(item.value)))) {
          return "Enter a valid length.";
        }
        return undefined;
      },
      onApply: next => {
        const list = Array.isArray(next.lines) ? next.lines : [];
        onApply({
          ...study,
          params: list.map(item => Number(item.value)),
          colors: list.map(item => item.color),
          widths: list.map(item => item.width),
          hiddenLines: list.map(item => !item.visible),
        });
      },
    };
  }

  const fields: SettingsField[] = definition.params.map((param, index) => {
    const label = param[0];
    if (typeof param[2] === "object") {
      return { key: String(index), kind: "select", label, options: param[2] };
    }
    return { key: String(index), kind: "number", label, min: param[2], max: param[3] ?? param[2], step: param[4] ?? 1 };
  });

  const values: SettingsValues = Object.fromEntries(
    definition.params.map(([, defaultValue], index) => [
      String(index),
      study.params[index] ?? defaultValue,
    ])
  );
  const defaults: SettingsValues = Object.fromEntries(
    definition.params.map(([, defaultValue], index) => [String(index), defaultValue])
  );

  return {
    key,
    title: definition.name,
    description: `Configure ${definition.label ?? definition.name} parameters.`,
    tabs: [{ id: "inputs", label: "Inputs", fields }],
    values,
    defaults: fields.length > 0 ? defaults : undefined,
    emptyMessage: "This indicator has no configurable settings.",
    validate: next => {
      if (study.kind === "macd" && Number(next["0"]) >= Number(next["1"])) {
        return "Fast length must be shorter than slow length.";
      }
      return undefined;
    },
    onApply: next => {
      const params = definition.params.map(([, defaultValue], index) => {
        const value = next[String(index)];
        return typeof defaultValue === "number" ? Number(value) : String(value);
      });
      onApply({ ...study, params });
    },
  };
}

interface Props {
  settings: SettingsSchema | null;
  onClose(): void;
}

export function SettingsModal({ settings, onClose }: Props) {
  return (
    <Dialog
      open={settings !== null}
      onOpenChange={nextOpen => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[390px] gap-0 overflow-visible rounded-2xl border border-[#2f2f2f] bg-[#161616] p-0 text-[#f0f0e9] shadow-[0_24px_64px_rgba(0,0,0,0.65)] ring-0"
      >
        {settings && <SettingsForm key={settings.key} settings={settings} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function TvCheckbox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange(next: boolean): void;
}) {
  return (
    <label className="relative inline-flex size-[18px] shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        data-slot="settings-input"
        aria-label={label}
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span className="inline-flex size-[18px] items-center justify-center rounded-[4px] border border-[#5a5a5a] bg-transparent text-[#111] transition-colors peer-checked:border-[#f0f0f0] peer-checked:bg-[#f0f0f0] peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
        {checked && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      </span>
    </label>
  );
}

function SquigglyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M1.5 9.5L5.2 5.2L10.3 10.8L14.5 6"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ThicknessPicker({
  width,
  color,
  open,
  label,
  onToggle,
  onClose,
  onSelect,
}: {
  width: LineThickness;
  color: string;
  open: boolean;
  label: string;
  onToggle(): void;
  onClose(): void;
  onSelect(next: LineThickness): void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onClose]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-slot="settings-thickness"
        aria-label={`${label} line thickness`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Line thickness"
        onClick={onToggle}
        className="inline-grid h-[34px] w-[36px] cursor-pointer place-items-center rounded-[8px] border border-[#3a3a3a] bg-transparent text-[#c8c8c8] transition-colors hover:border-[#5a5a5a] hover:text-white aria-expanded:border-[#6e6e6e] aria-expanded:text-white"
      >
        <SquigglyIcon />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Line thickness"
          className="absolute right-0 top-full z-30 mt-1.5 flex w-[124px] flex-col gap-0.5 rounded-[10px] border border-[#3a3a3a] bg-[#1e1e1e] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
        >
          {THICKNESS_OPTIONS.map(option => {
            const active = option === width;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                data-slot="settings-thickness-option"
                aria-checked={active}
                onClick={() => {
                  onSelect(option);
                  onClose();
                }}
                className={`flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 text-xs tabular-nums transition-colors ${
                  active
                    ? "bg-[#303030] text-white"
                    : "text-[#c8c8c8] hover:bg-[#282828] hover:text-white"
                }`}
              >
                <span
                  className="flex-1 rounded-full"
                  style={{ height: `${option}px`, backgroundColor: color }}
                />
                <span>{option}px</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SettingsForm({ settings, onClose }: { settings: SettingsSchema; onClose(): void }) {
  const [draft, setDraft] = useState<SettingsValues>(settings.values);
  const [activeTab, setActiveTab] = useState(settings.tabs[0]?.id ?? "");
  const [openThickness, setOpenThickness] = useState<number | null>(null);
  const [error, setError] = useState("");
  const currentTab = settings.tabs.find(tab => tab.id === activeTab) ?? settings.tabs[0];
  const hasFields = settings.tabs.some(tab => tab.fields.length > 0);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasFields) {
      onClose();
      return;
    }
    const validationError = settings.validate?.(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    settings.onApply(draft);
    onClose();
  }

  return (
    <form className="flex flex-col" onSubmit={handleSubmit}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-5 pb-3.5">
        <DialogTitle className="text-[19px] font-semibold tracking-[-0.015em] text-[#f0f0f0]">
          {settings.title}
        </DialogTitle>
        <DialogDescription className="sr-only">{settings.description}</DialogDescription>
        <button
          type="button"
          data-slot="settings-close"
          aria-label="Close"
          onClick={onClose}
          className="inline-grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-[#b8b8b8] transition-colors hover:bg-[#2a2a2a] hover:text-white"
        >
          <X size={18} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5">
        <div role="tablist" className="flex items-center gap-6 border-b border-[#3a3a3a]">
          {settings.tabs.map(tab => {
            const selected = tab.id === currentTab?.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-slot="settings-tab"
                aria-selected={selected}
                onClick={() => {
                  setOpenThickness(null);
                  setActiveTab(tab.id);
                }}
                className={`relative -mb-[1px] cursor-pointer border-0 bg-transparent pb-2.5 text-[14px] font-semibold transition-colors ${
                  selected ? "text-[#f0f0f0]" : "text-[#a3a3a3] hover:text-[#dcdcdc]"
                }`}
              >
                {tab.label}
                {selected && (
                  <span
                    className="absolute inset-x-0 bottom-[-1px] h-[3px] rounded-full bg-[#f0f0f0]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="flex min-h-[168px] flex-col gap-3.5 px-5 py-5">
        {currentTab && currentTab.fields.length > 0 ? (
          currentTab.fields.map(field => {
            if (field.kind === "toggle") {
              return (
                <label
                  key={field.key}
                  className="flex cursor-pointer items-start gap-3"
                >
                  <span className="mt-0.5">
                    <TvCheckbox
                      checked={Boolean(draft[field.key])}
                      label={field.label}
                      onChange={checked =>
                        setDraft(current => ({ ...current, [field.key]: checked }))
                      }
                    />
                  </span>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] font-medium text-[#e6e6e6]">{field.label}</span>
                    {field.description && (
                      <p className="text-xs leading-relaxed text-[#9a9a9a]">
                        {field.description}
                      </p>
                    )}
                  </div>
                </label>
              );
            }

            if (field.kind === "number-list") {
              const items = Array.isArray(draft[field.key]) ? (draft[field.key] as LineStyleItem[]) : [];
              return (
                <div key={field.key} className="flex flex-col gap-3">
                  {items.map((item, index) => (
                    <div key={index} className="flex items-center justify-between gap-4">
                      <span className="text-[14px] text-[#e6e6e6] tabular-nums">
                        {item.value === "" ? `${field.itemLabel} ${index + 1}` : item.value}
                      </span>
                      <div className="relative w-[112px]">
                        <input
                          data-slot="settings-input"
                          type="number"
                          aria-label={`${field.itemLabel} ${index + 1} length`}
                          className="h-[34px] w-full rounded-[8px] border border-[#3a3a3a] bg-transparent pl-3 pr-8 text-[14px] text-[#f0f0f0] tabular-nums outline-none transition-colors hover:border-[#555] focus:border-[#787878] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={item.value === "" ? "" : String(item.value)}
                          min={field.min}
                          max={field.max}
                          step={field.step ?? 1}
                          required
                          onChange={event => {
                            setError("");
                            const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                            setDraft(current => {
                              const list = Array.isArray(current[field.key]) ? [...(current[field.key] as LineStyleItem[])] : [];
                              list[index] = { ...list[index], value: nextValue };
                              return { ...current, [field.key]: list };
                            });
                          }}
                        />
                        <button
                          type="button"
                          data-slot="settings-remove"
                          aria-label={`Remove ${field.itemLabel} ${index + 1}`}
                          title={`Remove ${field.itemLabel} ${index + 1}`}
                          onClick={() => {
                            setError("");
                            setDraft(current => {
                              const list = Array.isArray(current[field.key]) ? (current[field.key] as LineStyleItem[]) : [];
                              return {
                                ...current,
                                [field.key]: list.filter((_, i) => i !== index),
                              };
                            });
                          }}
                          className="absolute right-2 top-1/2 inline-grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded border-0 bg-transparent text-[#8c8c8c] transition-colors hover:bg-[#2a2a2a] hover:text-white"
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-slot="settings-add"
                    onClick={() => {
                      setError("");
                      setDraft(current => {
                        const list = Array.isArray(current[field.key]) ? (current[field.key] as LineStyleItem[]) : [];
                        return {
                          ...current,
                          [field.key]: [
                            ...list,
                            {
                              value: field.defaultValue,
                              color: field.defaultColor(list.length),
                              width: 1,
                              visible: true,
                            },
                          ],
                        };
                      });
                    }}
                    className="mt-0.5 inline-flex h-[32px] w-[112px] cursor-pointer items-center justify-center gap-1.5 self-end rounded-[8px] border border-[#3a3a3a] bg-transparent px-3 text-[13px] font-medium text-[#d4d4d4] transition-colors hover:border-[#5a5a5a] hover:bg-[#242424] hover:text-white"
                  >
                    Add
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              );
            }

            if (field.kind === "style-list") {
              const items = Array.isArray(draft[field.key]) ? (draft[field.key] as LineStyleItem[]) : [];
              return (
                <div key={field.key} className="flex flex-col gap-3">
                  {items.map((item, index) => {
                    const rowLabel = item.value === "" ? `${field.itemLabel} ${index + 1}` : String(item.value);
                    return (
                      <div key={index} className="grid grid-cols-[84px_auto_auto] items-center gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <TvCheckbox
                            checked={item.visible}
                            label={`Show ${rowLabel}`}
                            onChange={visible => {
                              setDraft(current => {
                                const list = Array.isArray(current[field.key]) ? [...(current[field.key] as LineStyleItem[])] : [];
                                list[index] = { ...list[index], visible };
                                return { ...current, [field.key]: list };
                              });
                            }}
                          />
                          <span className="text-[14px] text-[#e6e6e6] tabular-nums">{rowLabel}</span>
                        </div>

                        {/* Color swatch + line thickness preview */}
                        <label
                          title={`Pick color for ${rowLabel}`}
                          className="relative inline-flex h-[34px] w-[88px] cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#3a3a3a] bg-transparent pl-[5px] pr-2.5 transition-colors hover:border-[#5a5a5a] focus-within:border-[#787878]"
                        >
                          <span
                            className="size-[22px] shrink-0 rounded-[5px]"
                            style={{ backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <span
                            className="flex-1 rounded-full"
                            style={{ height: `${item.width}px`, backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <input
                            type="color"
                            data-slot="settings-input"
                            aria-label={`${rowLabel} color`}
                            value={item.color}
                            onChange={event => {
                              const nextColor = event.target.value;
                              setDraft(current => {
                                const list = Array.isArray(current[field.key]) ? [...(current[field.key] as LineStyleItem[])] : [];
                                list[index] = { ...list[index], color: nextColor };
                                return { ...current, [field.key]: list };
                              });
                            }}
                            className="absolute inset-0 size-full cursor-pointer opacity-0"
                          />
                        </label>

                        {/* Line thickness selector */}
                        <ThicknessPicker
                          width={item.width}
                          color={item.color}
                          label={rowLabel}
                          open={openThickness === index}
                          onToggle={() => setOpenThickness(current => (current === index ? null : index))}
                          onClose={() => setOpenThickness(null)}
                          onSelect={width => {
                            setDraft(current => {
                              const list = Array.isArray(current[field.key]) ? [...(current[field.key] as LineStyleItem[])] : [];
                              list[index] = { ...list[index], width };
                              return { ...current, [field.key]: list };
                            });
                          }}
                        />
                      </div>
                    );
                  })}
                  {items.length === 0 && (
                    <p className="text-[13px] text-[#9a9a9a]">
                      Add a length in the Inputs tab to style it.
                    </p>
                  )}
                </div>
              );
            }

            if (field.kind === "select") {
              return (
                <div key={field.key} className="flex items-center justify-between gap-4">
                  <span className="text-[14px] text-[#e6e6e6]">{field.label}</span>
                  <select
                    data-slot="settings-input"
                    className="h-[34px] rounded-[8px] border border-[#3a3a3a] bg-[#161616] px-2.5 text-[14px] text-[#f0f0f0] outline-none hover:border-[#555] focus:border-[#787878]"
                    value={String(draft[field.key] ?? "")}
                    onChange={event => {
                      setError("");
                      setDraft(current => ({
                        ...current,
                        [field.key]: event.target.value,
                      }));
                    }}
                  >
                    {Object.entries(field.options).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            }

            return (
              <div key={field.key} className="flex items-center justify-between gap-4">
                <span className="text-[14px] text-[#e6e6e6]">{field.label}</span>
                <input
                  data-slot="settings-input"
                  type="number"
                  className="h-[34px] w-[112px] rounded-[8px] border border-[#3a3a3a] bg-transparent px-3 text-[14px] text-[#f0f0f0] tabular-nums outline-none transition-colors hover:border-[#555] focus:border-[#787878] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  value={draft[field.key] === undefined ? "" : String(draft[field.key])}
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 1}
                  required
                  onChange={event => {
                    setError("");
                    setDraft(current => ({
                      ...current,
                      [field.key]: event.target.value === "" ? "" : Number(event.target.value),
                    }));
                  }}
                />
              </div>
            );
          })
        ) : (
          <p className="text-[13px] text-[#9a9a9a]">
            {settings.emptyMessage ?? "No configurable settings."}
          </p>
        )}

        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-5 pb-5 pt-2">
        {settings.defaults ? (
          <button
            type="button"
            data-slot="settings-defaults"
            onClick={() => {
              setError("");
              setOpenThickness(null);
              setDraft(settings.defaults!);
            }}
            className="inline-flex h-[36px] cursor-pointer items-center rounded-[10px] border border-[#3a3a3a] bg-transparent px-3.5 text-[14px] font-medium text-[#d4d4d4] transition-colors hover:border-[#5a5a5a] hover:bg-[#242424] hover:text-white"
          >
            Defaults
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2.5">
          {hasFields ? (
            <>
              <button
                type="button"
                data-slot="settings-cancel"
                onClick={onClose}
                className="inline-flex h-[36px] cursor-pointer items-center rounded-[10px] border border-[#e0e0e0] bg-transparent px-4 text-[14px] font-medium text-[#f0f0f0] transition-colors hover:bg-[#262626]"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-slot="settings-ok"
                className="inline-flex h-[36px] cursor-pointer items-center rounded-[10px] border border-[#f0f0f0] bg-[#f0f0f0] px-4 text-[14px] font-semibold text-[#111111] transition-colors hover:bg-white"
              >
                Ok
              </button>
            </>
          ) : (
            <button
              type="button"
              data-slot="settings-cancel"
              onClick={onClose}
              className="inline-flex h-[36px] cursor-pointer items-center rounded-[10px] border border-[#e0e0e0] bg-transparent px-4 text-[14px] font-medium text-[#f0f0f0] transition-colors hover:bg-[#262626]"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
