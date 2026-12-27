import { useState } from "react";
import type { FormEvent } from "react";
import { XIcon } from "lucide-react";
import engine from "@/lib/engine.js";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { isMultiLineIndicator } from "./config/indicators";
import { studyToken } from "./model";
import type { Pane, Parameter, StrategyResult, Study, StudyTab } from "./model";

const NUMBER_INPUT_CLASS =
  "tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function buildDefaults(specs: Parameter[]): Array<number | string> {
  return specs.map(([, defaultValue]) => defaultValue);
}

interface StudiesProps {
  open: boolean;
  pane: Pane;
  tab: StudyTab;
  tests: StrategyResult[];
  close(): void;
  change(studies: Study[]): void;
}

export function Studies({ open, pane, tab, tests, close, change }: StudiesProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) close();
      }}
    >
      <DialogContent id="study-panel" className="sm:max-w-[440px]">
        {open && (
          <StudiesForm
            key={`${pane.symbol}:${pane.interval}:${pane.source}:${tab}`}
            pane={pane}
            tab={tab}
            tests={tests}
            close={close}
            change={change}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function StudiesForm({ pane, tab, tests, close, change }: Omit<StudiesProps, "open">) {
  const strategy = tab === "strategies";
  const options = engine[tab];
  const optionItems = Object.entries(options).map(([value, item]) => ({
    value,
    label: item.name,
  }));
  const initialKind = optionItems[0]?.value ?? "";
  const [kind, setKind] = useState(initialKind);
  const [values, setValues] = useState<Array<number | string>>(() => {
    const initialSpecs = strategy ? [...options[initialKind].params, engine.fee] : options[initialKind].params;
    return buildDefaults(initialSpecs);
  });
  const [feedback, setFeedback] = useState("");
  const specs = strategy ? [...options[kind].params, engine.fee] : options[kind].params;

  function selectKind(nextKind: string) {
    const nextSpecs = strategy ? [...options[nextKind].params, engine.fee] : options[nextKind].params;
    setKind(nextKind);
    setValues(buildDefaults(nextSpecs));
    setFeedback("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = specs.map(([, defaultValue], i) => {
      const value = values[i] ?? defaultValue;
      return typeof defaultValue === "number" ? Number(value) : String(value);
    });
    if (params.some((value, i) => typeof specs[i][1] === "number" && (values[i] === "" || !Number.isFinite(Number(value))))) {
      setFeedback("Enter valid parameter values.");
      return;
    }
    if (["cross", "smaCross", "macd"].includes(kind) && Number(params[0]) >= Number(params[1])) {
      setFeedback("Fast length must be shorter than slow length.");
      return;
    }
    if (kind === "reversion" && Number(params[1]) >= Number(params[2])) {
      setFeedback("The buy threshold must be lower than the sell threshold.");
      return;
    }
    setFeedback("");
    change([...pane[tab], { kind, params }]);
  }

  return (
    <div className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>{strategy ? "Strategies" : "Indicators"}</DialogTitle>
        <DialogDescription>
          {pane.symbol} · {pane.source === "csv" ? "CSV" : pane.interval}
        </DialogDescription>
      </DialogHeader>

      <form className="flex flex-col gap-4" onSubmit={submit}>
        <FieldGroup className="gap-3.5">
          <Field orientation="horizontal" className="justify-between">
            <FieldLabel htmlFor="study-kind" className="font-normal">
              {strategy ? "Strategy" : "Indicator"}
            </FieldLabel>
            <Select
              items={optionItems}
              value={kind}
              onValueChange={next => {
                if (next == null) return;
                selectKind(String(next));
              }}
            >
              <SelectTrigger id="study-kind" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="bg-secondary ring-border">
                <SelectGroup>
                  {optionItems.map(item => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          {specs.map(([name, , min, max, step], i) => {
            const id = `study-param-${kind}-${i}`;
            if (typeof min === "object") {
              const selectItems = Object.entries(min).map(([value, label]) => ({
                value,
                label,
              }));
              return (
                <Field key={name} orientation="horizontal" className="justify-between">
                  <FieldLabel htmlFor={id} className="font-normal">
                    {name}
                  </FieldLabel>
                  <Select
                    items={selectItems}
                    value={String(values[i] ?? "")}
                    onValueChange={next => {
                      if (next == null) return;
                      setFeedback("");
                      setValues(current => current.map((item, j) => (j === i ? String(next) : item)));
                    }}
                  >
                    <SelectTrigger id={id} className="w-56">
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

            return (
              <Field key={name} orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor={id} className="font-normal">
                  {name}
                </FieldLabel>
                <Input
                  id={id}
                  type="number"
                  className={`w-28 ${NUMBER_INPUT_CLASS}`}
                  value={values[i] === undefined ? "" : String(values[i])}
                  min={min}
                  max={max}
                  step={step ?? 1}
                  required
                  onChange={event => {
                    setFeedback("");
                    const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                    setValues(current => current.map((item, j) => (j === i ? nextValue : item)));
                  }}
                />
              </Field>
            );
          })}
        </FieldGroup>

        {feedback && <FieldError role="status">{feedback}</FieldError>}

        <Button type="submit" className="self-end">
          {strategy ? "Run backtest" : "Add indicator"}
        </Button>
      </form>

      <Separator />

      <div className="flex flex-col gap-2.5">
        <div className="text-xs font-medium text-muted-foreground">
          {strategy ? "Active strategies" : "Active indicators"}
        </div>

        {pane[tab].length > 0 ? (
          <ul className="flex max-h-[220px] flex-col gap-2 overflow-y-auto pr-0.5">
            {pane[tab].map((study, i) => {
              const definition = options[study.kind];
              if (!definition) return null;
              const parameters = isMultiLineIndicator(study.kind)
                ? study.params.length > 0 ? [`Length ${study.params.join(", ")}`] : []
                : definition.params.flatMap(([label, , paramValues], j) => {
                  if (typeof paramValues === "object") return [paramValues[String(study.params[j])]];
                  if (study.kind === "rules" && ((j === 4 && study.params[0] !== "lowRsi") || (j === 5 && study.params[1] !== "highRsi"))) return [];
                  return [`${label} ${study.params[j]}`];
                });
              if (strategy) parameters.push(`${study.params.at(-1)} bps per fill`);
              const test = tests[i];
              return (
                <li
                  key={i}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-input/20 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: `var(${studyToken(i + (strategy ? 2 : 0))})` }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{definition.name}</span>
                    </h3>
                    {parameters.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {parameters.join(" / ")}
                      </p>
                    )}
                    {strategy && (
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {test
                          ? `${test.total >= 0 ? "+" : ""}${test.total.toFixed(2)}% return / ${test.closed} closed / ${test.wins} wins / ${test.drawdown.toFixed(2)}% drawdown${test.open ? " / open position" : ""}`
                          : "Waiting for chart data."}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${definition.name} ${i + 1}`}
                    title={`Remove ${definition.name}`}
                    onClick={() => change(pane[tab].filter((_, j) => j !== i))}
                  >
                    <XIcon />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {strategy ? "No strategies on this chart." : "No indicators on this chart."}
          </p>
        )}

        {strategy && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Each test runs independently over the loaded candles. Long only, full equity, signals at close and fills at next open. Open positions use the final close. Fees are included and slippage is omitted.
          </p>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}
