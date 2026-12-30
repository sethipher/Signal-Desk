import { useState } from "react";
import type { FormEvent } from "react";
import { PlusIcon, XIcon } from "lucide-react";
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
import { cssColor, studyToken } from "../model.js";
import type { LineThickness } from "../model.js";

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
      <DialogContent className="sm:max-w-100">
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
        <Separator className="mt-0.75 mb-4" />

        {settings.tabs.map(tab => (
          <TabsContent key={tab.id} value={tab.id} className="min-h-35">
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
