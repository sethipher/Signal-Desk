import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import engine from "../engine.js";
import { isMultiLineIndicator } from "./config/indicators";
import { studyToken } from "./model";
import type { Pane, StrategyResult, Study, StudyTab } from "./model";

export function Studies({ pane, tab, tests, close, change }: {
  pane: Pane; tab: StudyTab; tests: StrategyResult[]; close(): void; change(studies: Study[]): void;
}) {
  const strategy = tab === "strategies";
  const options = engine[tab];
  const [kind, setKind] = useState(Object.keys(options)[0]);
  const [feedback, setFeedback] = useState("");
  const specs = strategy ? [...options[kind].params, engine.fee] : options[kind].params;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = specs.map(([, defaultValue], i) => {
      const value = String(form.get(String(i)) ?? "");
      return typeof defaultValue === "number" ? Number(value) : value;
    });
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

  return <aside id="study-panel" className="inspector" aria-label="Active chart tools">
    <header className="inspector-head">
      <div><span className="subtle">Active chart</span><h2 id="active-title">{pane.symbol}</h2></div>
      <div className="inspector-actions">
        <span className="interval-label">{pane.source === "csv" ? "CSV" : pane.interval}</span>
        <button type="button" aria-label="Close chart tools" onClick={close}>×</button>
      </div>
    </header>
    <form className="study-form" onSubmit={submit}>
      <label>{strategy ? "Strategy" : "Indicator"}
        <select value={kind} onChange={event => { setKind(event.target.value); setFeedback(""); }}>
          {Object.entries(options).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
        </select>
      </label>
      {specs.length > 0 && <div className="fields" key={kind}>
        {specs.map(([name, value, min, max, step], i) => <label key={name}>{name}
          {typeof min === "object" ? <select name={String(i)} defaultValue={value}>
            {Object.entries(min).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select> : <input name={String(i)} type="number" defaultValue={value} min={min} max={max} step={step ?? 1} required />}
        </label>)}
      </div>}
      <button className="primary">{strategy ? "Run backtest" : "Add indicator"}</button>
      <p className="study-meta" role="status">{feedback}</p>
    </form>
    <ul className="study-list">{pane[tab].map((study, i) => {
      const definition = options[study.kind];
      if (!definition) return null;
      const parameters = isMultiLineIndicator(study.kind)
        ? study.params.length > 0 ? [`Length ${study.params.join(", ")}`] : []
        : definition.params.flatMap(([label, , values], j) => {
          if (typeof values === "object") return [values[String(study.params[j])]];
          if (study.kind === "rules" && ((j === 4 && study.params[0] !== "lowRsi") || (j === 5 && study.params[1] !== "highRsi"))) return [];
          return [`${label} ${study.params[j]}`];
        });
      if (strategy) parameters.push(`${study.params.at(-1)} bps per fill`);
      const test = tests[i];
      return <li className="study-row" key={i}>
        <div>
          <h3><span className="swatch" style={{ "--study-color": `var(${studyToken(i + (strategy ? 2 : 0))})` } as CSSProperties} />{definition.name}</h3>
          {parameters.length > 0 && <p className="study-meta">{parameters.join(" / ")}</p>}
          {strategy && <p className="study-meta">{test
            ? `${test.total >= 0 ? "+" : ""}${test.total.toFixed(2)}% return / ${test.closed} closed / ${test.wins} wins / ${test.drawdown.toFixed(2)}% drawdown${test.open ? " / open position" : ""}`
            : "Waiting for chart data."}</p>}
        </div>
        <button type="button" aria-label={`Remove ${definition.name} ${i + 1}`} onClick={() => change(pane[tab].filter((_, j) => j !== i))}>×</button>
      </li>;
    })}</ul>
    {pane[tab].length === 0 && <p className="study-empty subtle">{strategy ? "No strategies on this chart." : "No indicators on this chart."}</p>}
    {strategy && <p className="model-note">Each test runs independently over the loaded candles. Long only, full equity, signals at close and fills at next open. Open positions use the final close. Fees are included and slippage is omitted.</p>}
  </aside>;
}
