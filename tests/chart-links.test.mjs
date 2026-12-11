import assert from "node:assert/strict";
import test from "node:test";
import { applyGroupEdit, candleAtTime, defaultLinkChannels, intersectDateRange } from "../src/chart-links.ts";
import { createWorkspace } from "../src/model.ts";

test("linked symbols propagate to group members, across workspace snapshots, with intervals independent by default", () => {
  const workspace = createWorkspace();
  workspace.groups = ["A", "A", "B", null];
  const other = createWorkspace();
  other.groups = [null, "A", null, null];
  const edit = { symbol: "ETH-USD", interval: "5m" };
  const changed = applyGroupEdit(workspace, "A", edit, defaultLinkChannels, 0);
  const remote = applyGroupEdit(other, "A", edit, defaultLinkChannels);
  assert.deepEqual(changed.panes.map(p => [p.symbol, p.interval]), [
    ["ETH-USD", "5m"], ["ETH-USD", "1H"], ["SPY", "1D"], ["ETH-USD", "1H"]
  ]);
  assert.equal(remote.panes[1].symbol, "ETH-USD");
  assert.equal(remote.panes[1].interval, "1H");
  assert.equal(remote.panes[0], other.panes[0]);
});

test("interval-only sync preserves independent tickers and respects CSV and market capabilities", () => {
  const workspace = createWorkspace();
  workspace.groups = ["A", "A", "A", "A"];
  workspace.panes[1].source = "csv";
  workspace.panes[2].source = "market";
  const channels = { ...defaultLinkChannels, symbol: false, interval: true };
  const next = applyGroupEdit(workspace, "A", { interval: "1s" }, channels, 0);
  assert.deepEqual(next.panes.map(p => p.interval), ["1s", "1H", "1D", "1s"]);
  assert.deepEqual(next.panes.map(p => p.symbol), workspace.panes.map(p => p.symbol));
  const changed = applyGroupEdit(workspace, "A", { symbol: "SPY" }, defaultLinkChannels, 0);
  assert.equal(changed.panes[1].source, "demo");
  assert.equal(changed.panes[1].symbol, "SPY");
  assert.equal(applyGroupEdit(workspace, null, { interval: "5m" }, channels), workspace);
});

const bar = seconds => ({ t: seconds * 1000, o: 1, h: 1, l: 1, c: 1, v: 1 });

test("crosshair uses the receiving candle's interval and skips missing history", () => {
  const bars = [bar(60), bar(120), bar(240)];
  assert.equal(candleAtTime(bars, 159, 60), bars[1]);
  assert.equal(candleAtTime(bars, 180, 60), undefined);
  assert.equal(candleAtTime(bars, 30, 60), undefined);
  assert.equal(candleAtTime(bars, 299, 60), bars[2]);
});

test("date range sync uses absolute time and clips to loaded history", () => {
  const bars = [bar(60), bar(120), bar(240)];
  assert.deepEqual(intersectDateRange({ from: 0, to: 170 }, bars), { from: 60, to: 170 });
  assert.deepEqual(intersectDateRange({ from: 70, to: 500 }, bars), { from: 70, to: 240 });
  assert.equal(intersectDateRange({ from: 300, to: 400 }, bars), undefined);
  assert.equal(intersectDateRange({ from: 60, to: 240 }, bars.slice(0, 1)), undefined);
});
