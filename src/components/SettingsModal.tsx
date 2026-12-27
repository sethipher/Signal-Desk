import { useState } from "react";
import type { FormEvent } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import engine from "@/lib/engine.js";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isMultiLineIndicator } from "../config/indicators.js";
import { cssColor, defaultForecastSettings, studyToken } from "../model.js";
import type { Drawing, ForecastSettings, LineThickness, Study } from "../model.js";

const THICKNESS_OPTIONS: LineThickness[] = [1, 2, 3, 4];
const NUMBER_INPUT_CLASS =
  "tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

export interface LineStyleItem {
  value: number | "";
  color: string;
  width: LineThickness;
  visible: boolean;
}

export type SettingsValue = boolean | number | string | LineStyleItem | LineStyleItem[];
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
      kind: "line-style";
      label: string;
    }
  | {
      key: string;
      kind: "select";
      label: string;
      options: Record<string, string>;
    };

export interface SettingsPreset {
  id: string;
  label: string;
  description?: string;
  values: SettingsValues;
}

export interface SettingsTab {
  id: string;
  label: string;
  fields: SettingsField[];
  presets?: SettingsPreset[];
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
    description: "Tune Kronos forecast inputs and chart display.",
    tabs: [
      {
        id: "inputs",
        label: "Inputs",
        presets: [
          {
            id: "conservative",
            label: "Conservative",
            description: "Lower temperature and tighter nucleus sampling across 8 paths.",
            values: { sampleCount: 8, temperature: 0.45, topP: 0.7 },
          },
          {
            id: "balanced",
            label: "Balanced",
            description: "Default Kronos sampling settings.",
            values: { sampleCount: 4, temperature: 1.0, topP: 0.9 },
          },
          {
            id: "exploratory",
            label: "Exploratory",
            description: "Higher temperature and wider spread across 8 paths.",
            values: { sampleCount: 8, temperature: 1.35, topP: 0.95 },
          },
        ],
        fields: [
          {
            key: "horizon",
            kind: "number",
            label: "Forecast bars",
            min: 1,
            max: 24,
            step: 1,
          },
          {
            key: "contextLength",
            kind: "number",
            label: "Context candles",
            min: 128,
            max: 512,
            step: 1,
          },
          {
            key: "sampleCount",
            kind: "number",
            label: "Samples",
            min: 1,
            max: 16,
            step: 1,
          },
          {
            key: "temperature",
            kind: "number",
            label: "Temperature",
            min: 0.1,
            max: 2,
            step: 0.05,
          },
          {
            key: "topP",
            kind: "number",
            label: "Top-p",
            min: 0.1,
            max: 1,
            step: 0.05,
          },
          {
            key: "includeForming",
            kind: "toggle",
            label: "Include forming candle",
            description: "Anchor forecasts on the live in-progress candle when available.",
          },
          {
            key: "deterministic",
            kind: "toggle",
            label: "Deterministic seed",
            description: "Return the same forecast when re-run on identical candles and settings.",
          },
        ],
      },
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
          {
            key: "showIndicators",
            kind: "toggle",
            label: "Show indicator forecasts",
            description: "Project active line indicators across the forecast horizon with dashed lines.",
          },
        ],
      },
    ],
    values: {
      horizon: settings.horizon,
      contextLength: settings.contextLength,
      sampleCount: settings.sampleCount,
      temperature: settings.temperature,
      topP: settings.topP,
      includeForming: settings.includeForming,
      deterministic: settings.deterministic,
      showOverlay: settings.showOverlay,
      showIndicators: settings.showIndicators,
    },
    defaults: {
      horizon: defaultForecastSettings.horizon,
      contextLength: defaultForecastSettings.contextLength,
      sampleCount: defaultForecastSettings.sampleCount,
      temperature: defaultForecastSettings.temperature,
      topP: defaultForecastSettings.topP,
      includeForming: defaultForecastSettings.includeForming,
      deterministic: defaultForecastSettings.deterministic,
      showOverlay: defaultForecastSettings.showOverlay,
      showIndicators: defaultForecastSettings.showIndicators,
    },
    validate: next => {
      if (!Number.isInteger(Number(next.horizon)) || Number(next.horizon) < 1 || Number(next.horizon) > 24) {
        return "Forecast bars must be a whole number between 1 and 24.";
      }
      if (!Number.isInteger(Number(next.contextLength)) || Number(next.contextLength) < 128 || Number(next.contextLength) > 512) {
        return "Context candles must be a whole number between 128 and 512.";
      }
      if (!Number.isInteger(Number(next.sampleCount)) || Number(next.sampleCount) < 1 || Number(next.sampleCount) > 16) {
        return "Samples must be a whole number between 1 and 16.";
      }
      const temperature = Number(next.temperature);
      if (!Number.isFinite(temperature) || temperature < 0.1 || temperature > 2) {
        return "Temperature must be between 0.1 and 2.";
      }
      const topP = Number(next.topP);
      if (!Number.isFinite(topP) || topP < 0.1 || topP > 1) {
        return "Top-p must be between 0.1 and 1.";
      }
      return undefined;
    },
    onApply: values =>
      onApply({
        horizon: Number(values.horizon),
        contextLength: Number(values.contextLength),
        sampleCount: Number(values.sampleCount),
        temperature: Number(values.temperature),
        topP: Number(values.topP),
        includeForming: Boolean(values.includeForming),
        deterministic: Boolean(values.deterministic),
        showOverlay: Boolean(values.showOverlay),
        showIndicators: Boolean(values.showIndicators),
      }),
  };
}

export function buildLevelSettings(
  key: string,
  drawing: Extract<Drawing, { kind: "level" }>,
  onApply: (next: Extract<Drawing, { kind: "level" }>) => void
): SettingsSchema {
  const defaultColor = cssColor("--primary");
  const style: LineStyleItem = {
    value: drawing.price,
    color: drawing.color || defaultColor,
    width: drawing.width ?? 1,
    visible: true,
  };
  return {
    key,
    title: "Horizontal level",
    description: "Configure horizontal level color and line thickness.",
    tabs: [
      {
        id: "style",
        label: "Style",
        fields: [{ key: "style", kind: "line-style", label: "Line" }],
      },
    ],
    values: { style },
    defaults: {
      style: { value: drawing.price, color: defaultColor, width: 1, visible: true },
    },
    onApply: next => {
      const updated = next.style as LineStyleItem;
      onApply({ ...drawing, color: updated.color, width: updated.width });
    },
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
      <DialogContent className="sm:max-w-[400px]">
        {settings && <SettingsForm key={settings.key} settings={settings} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function LineWaveIcon({ width }: { width: LineThickness }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 9.5L5.8 5.2L10.2 10.8L13.5 6"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LineStyleControls({
  label,
  color,
  width,
  onColorChange,
  onWidthChange,
}: {
  label: string;
  color: string;
  width: LineThickness;
  onColorChange(color: string): void;
  onWidthChange(width: LineThickness): void;
}) {
  return (
    <>
      <label
        title={`Pick color for ${label}`}
        className="relative inline-flex h-8 w-22 cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-input/30 pr-2.5 pl-1.5 transition-colors hover:bg-input/50 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
      >
        <span
          className="size-5 shrink-0 rounded-md ring-1 ring-inset ring-foreground/20"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span
          className="flex-1 rounded-full"
          style={{ height: `${width}px`, backgroundColor: color }}
          aria-hidden="true"
        />
        <input
          type="color"
          data-slot="settings-color-input"
          aria-label={`${label} color`}
          value={color}
          onChange={event => onColorChange(event.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`${label} line thickness`}
              title="Line thickness"
            />
          }
        >
          <LineWaveIcon width={width} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-32 bg-secondary ring-border">
          <DropdownMenuGroup>
            <DropdownMenuRadioGroup
              value={String(width)}
              onValueChange={value => onWidthChange(Number(value) as LineThickness)}
            >
              {THICKNESS_OPTIONS.map(option => (
                <DropdownMenuRadioItem key={option} value={String(option)}>
                  <span
                    className="w-10 rounded-full"
                    style={{
                      height: `${option}px`,
                      backgroundColor: color,
                    }}
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">{option}px</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function SettingsForm({ settings, onClose }: { settings: SettingsSchema; onClose(): void }) {
  const [draft, setDraft] = useState<SettingsValues>(settings.values);
  const [activeTab, setActiveTab] = useState(settings.tabs[0]?.id ?? "");
  const [error, setError] = useState("");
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
    <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{settings.title}</DialogTitle>
        <DialogDescription className="sr-only">{settings.description}</DialogDescription>
      </DialogHeader>

      <Tabs
        value={activeTab}
        onValueChange={next => setActiveTab(String(next))}
        className="gap-0"
      >
        <TabsList variant="line" className="gap-4 p-0">
          {settings.tabs.map(tab => (
            <TabsTrigger key={tab.id} value={tab.id} className="px-0">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <Separator className="mt-[3px] mb-4" />

        {settings.tabs.map(tab => (
          <TabsContent key={tab.id} value={tab.id} className="min-h-[140px]">
            {tab.presets && tab.presets.length > 0 && (
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Preset</span>
                <div className="flex items-center gap-1" role="group" aria-label="Forecast presets">
                  {tab.presets.map(preset => {
                    const isActive = Object.entries(preset.values).every(
                      ([key, val]) => draft[key] === val
                    );
                    return (
                      <Button
                        key={preset.id}
                        type="button"
                        size="xs"
                        variant={isActive ? "default" : "outline"}
                        title={preset.description}
                        aria-pressed={isActive}
                        onClick={() => {
                          setError("");
                          setDraft(current => ({ ...current, ...preset.values }));
                        }}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
            {tab.fields.length > 0 ? (
              <FieldGroup className="gap-3.5">
                {tab.fields.map(field => {
                  if (field.kind === "toggle") {
                    const id = `${settings.key}-${field.key}`;
                    return (
                      <Field key={field.key} orientation="horizontal">
                        <Checkbox
                          id={id}
                          checked={Boolean(draft[field.key])}
                          onCheckedChange={checked =>
                            setDraft(current => ({
                              ...current,
                              [field.key]: Boolean(checked),
                            }))
                          }
                        />
                        <FieldContent>
                          <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
                          {field.description && (
                            <FieldDescription>{field.description}</FieldDescription>
                          )}
                        </FieldContent>
                      </Field>
                    );
                  }

                  if (field.kind === "number-list") {
                    const items = Array.isArray(draft[field.key])
                      ? (draft[field.key] as LineStyleItem[])
                      : [];
                    return (
                      <div key={field.key} className="flex flex-col gap-3">
                        {items.map((item, index) => {
                          const id = `${settings.key}-${field.key}-${index}`;
                          const rowLabel =
                            item.value === ""
                              ? `${field.itemLabel} ${index + 1}`
                              : String(item.value);
                          return (
                            <Field key={index} orientation="horizontal" className="justify-between">
                              <FieldLabel htmlFor={id} className="tabular-nums font-normal">
                                {rowLabel}
                              </FieldLabel>
                              <InputGroup className="w-28">
                                <InputGroupInput
                                  id={id}
                                  type="number"
                                  className={NUMBER_INPUT_CLASS}
                                  value={item.value === "" ? "" : String(item.value)}
                                  min={field.min}
                                  max={field.max}
                                  step={field.step ?? 1}
                                  required
                                  onChange={event => {
                                    setError("");
                                    const nextValue =
                                      event.target.value === ""
                                        ? ""
                                        : Number(event.target.value);
                                    setDraft(current => {
                                      const list = Array.isArray(current[field.key])
                                        ? [...(current[field.key] as LineStyleItem[])]
                                        : [];
                                      list[index] = { ...list[index], value: nextValue };
                                      return { ...current, [field.key]: list };
                                    });
                                  }}
                                />
                                <InputGroupAddon align="inline-end">
                                  <InputGroupButton
                                    size="icon-xs"
                                    aria-label={`Remove ${field.itemLabel} ${index + 1}`}
                                    title={`Remove ${field.itemLabel} ${index + 1}`}
                                    onClick={() => {
                                      setError("");
                                      setDraft(current => {
                                        const list = Array.isArray(current[field.key])
                                          ? (current[field.key] as LineStyleItem[])
                                          : [];
                                        return {
                                          ...current,
                                          [field.key]: list.filter((_, i) => i !== index),
                                        };
                                      });
                                    }}
                                  >
                                    <XIcon />
                                  </InputGroupButton>
                                </InputGroupAddon>
                              </InputGroup>
                            </Field>
                          );
                        })}
                        <Button
                          type="button"
                          variant="outline"
                          className="w-28 self-end"
                          onClick={() => {
                            setError("");
                            setDraft(current => {
                              const list = Array.isArray(current[field.key])
                                ? (current[field.key] as LineStyleItem[])
                                : [];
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
                        >
                          Add
                          <PlusIcon data-icon="inline-end" />
                        </Button>
                      </div>
                    );
                  }

                  if (field.kind === "style-list") {
                    const items = Array.isArray(draft[field.key])
                      ? (draft[field.key] as LineStyleItem[])
                      : [];
                    return (
                      <div key={field.key} className="flex flex-col gap-3">
                        {items.map((item, index) => {
                          const id = `${settings.key}-${field.key}-visible-${index}`;
                          const rowLabel =
                            item.value === ""
                              ? `${field.itemLabel} ${index + 1}`
                              : String(item.value);
                          return (
                            <div
                              key={index}
                              className="grid grid-cols-[84px_auto_auto] items-center gap-2.5"
                            >
                              <Field orientation="horizontal" className="w-auto gap-2.5">
                                <Checkbox
                                  id={id}
                                  checked={item.visible}
                                  onCheckedChange={checked => {
                                    setDraft(current => {
                                      const list = Array.isArray(current[field.key])
                                        ? [...(current[field.key] as LineStyleItem[])]
                                        : [];
                                      list[index] = { ...list[index], visible: Boolean(checked) };
                                      return { ...current, [field.key]: list };
                                    });
                                  }}
                                />
                                <FieldLabel htmlFor={id} className="tabular-nums font-normal">
                                  {rowLabel}
                                </FieldLabel>
                              </Field>

                              <LineStyleControls
                                label={rowLabel}
                                color={item.color}
                                width={item.width}
                                onColorChange={nextColor => {
                                  setDraft(current => {
                                    const list = Array.isArray(current[field.key])
                                      ? [...(current[field.key] as LineStyleItem[])]
                                      : [];
                                    list[index] = { ...list[index], color: nextColor };
                                    return { ...current, [field.key]: list };
                                  });
                                }}
                                onWidthChange={nextWidth => {
                                  setDraft(current => {
                                    const list = Array.isArray(current[field.key])
                                      ? [...(current[field.key] as LineStyleItem[])]
                                      : [];
                                    list[index] = { ...list[index], width: nextWidth };
                                    return { ...current, [field.key]: list };
                                  });
                                }}
                              />
                            </div>
                          );
                        })}
                        {items.length === 0 && (
                          <p className="text-sm text-muted-foreground">
                            Add a length in the Inputs tab to style it.
                          </p>
                        )}
                      </div>
                    );
                  }

                  if (field.kind === "line-style") {
                    const item = draft[field.key] as LineStyleItem;
                    return (
                      <div
                        key={field.key}
                        className="grid grid-cols-[84px_auto_auto] items-center gap-2.5"
                      >
                        <span className="text-sm font-normal">{field.label}</span>
                        <LineStyleControls
                          label={field.label}
                          color={item.color}
                          width={item.width}
                          onColorChange={nextColor => {
                            setDraft(current => ({
                              ...current,
                              [field.key]: { ...(current[field.key] as LineStyleItem), color: nextColor },
                            }));
                          }}
                          onWidthChange={nextWidth => {
                            setDraft(current => ({
                              ...current,
                              [field.key]: { ...(current[field.key] as LineStyleItem), width: nextWidth },
                            }));
                          }}
                        />
                      </div>
                    );
                  }

                  if (field.kind === "select") {
                    const id = `${settings.key}-${field.key}`;
                    const selectItems = Object.entries(field.options).map(([value, label]) => ({
                      value,
                      label,
                    }));
                    return (
                      <Field key={field.key} orientation="horizontal" className="justify-between">
                        <FieldLabel htmlFor={id} className="font-normal">
                          {field.label}
                        </FieldLabel>
                        <Select
                          items={selectItems}
                          value={String(draft[field.key] ?? "")}
                          onValueChange={value => {
                            if (value == null) return;
                            setError("");
                            setDraft(current => ({
                              ...current,
                              [field.key]: String(value),
                            }));
                          }}
                        >
                          <SelectTrigger id={id} className="w-40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false} className="bg-secondary ring-border">
                            <SelectGroup>
                              {selectItems.map(item => (
                                <SelectItem key={item.value} value={item.value}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    );
                  }

                  const id = `${settings.key}-${field.key}`;
                  return (
                    <Field
                      key={field.key}
                      orientation="horizontal"
                      className="justify-between"
                      data-invalid={Boolean(error) || undefined}
                    >
                      <FieldLabel htmlFor={id} className="font-normal">
                        {field.label}
                      </FieldLabel>
                      <Input
                        id={id}
                        type="number"
                        className={`w-28 ${NUMBER_INPUT_CLASS}`}
                        aria-invalid={Boolean(error) || undefined}
                        value={draft[field.key] === undefined ? "" : String(draft[field.key])}
                        min={field.min}
                        max={field.max}
                        step={field.step ?? 1}
                        required
                        onChange={event => {
                          setError("");
                          setDraft(current => ({
                            ...current,
                            [field.key]:
                              event.target.value === "" ? "" : Number(event.target.value),
                          }));
                        }}
                      />
                    </Field>
                  );
                })}
              </FieldGroup>
            ) : (
              <p className="text-sm text-muted-foreground">
                {settings.emptyMessage ?? "No configurable settings."}
              </p>
            )}
          </TabsContent>
        ))}

        {error && <FieldError className="mt-2">{error}</FieldError>}
      </Tabs>

      <DialogFooter className="sm:justify-between">
        {settings.defaults ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setError("");
              setDraft(settings.defaults!);
            }}
          >
            Defaults
          </Button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {hasFields ? (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Ok</Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </DialogFooter>
    </form>
  );
}
