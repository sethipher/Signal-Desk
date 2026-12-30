import type { LineStyleItem, SettingsField, SettingsSchema, SettingsValues } from "@/components/SettingsModal";
import { cssColor, studyToken } from "@/model";
import type { Study } from "@/model";
import { indicators } from "./registry";

export function buildIndicatorSettings(
  key: string,
  study: Study,
  indicatorIndex: number,
  onApply: (next: Study) => void
): SettingsSchema | null {
  const definition = indicators[study.kind];
  if (!definition) return null;

  const isMultiLength = definition.multiLine;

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
    validate: next => definition.validate?.(definition.params.map((_, index) => typeof next[String(index)] === "number" ? Number(next[String(index)]) : String(next[String(index)]))),
    onApply: next => {
      const params = definition.params.map(([, defaultValue], index) => {
        const value = next[String(index)];
        return typeof defaultValue === "number" ? Number(value) : String(value);
      });
      onApply({ ...study, params });
    },
  };
}
