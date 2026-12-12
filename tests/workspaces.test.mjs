import assert from "node:assert/strict";
import test from "node:test";
import { createWorkspace, readWorkspace } from "../src/model.ts";
import { addWorkspaceTab, closeWorkspaceTab, dockedWorkspaceTabs, moveWorkspaceTab, originalWorkspace, readWorkspaceTabs, renameWorkspaceTab, workspaceKey } from "../src/workspaces.ts";

test("new workspace tabs have independent names and storage keys", () => {
  const first = readWorkspaceTabs(null);
  const added = addWorkspaceTab(first, "second");
  assert.deepEqual(added.tabs.map(tab => tab.name), ["Chart 1", "Chart 2"]);
  assert.equal(added.active, "second");
  assert.notEqual(workspaceKey(originalWorkspace), workspaceKey("second"));
  const renamed = renameWorkspaceTab(added, "second", "  Crypto  ");
  assert.equal(renamed.tabs[1].name, "Crypto");
  assert.equal(renameWorkspaceTab(renamed, "second", "  "), renamed);
  assert.deepEqual(readWorkspaceTabs(JSON.stringify(renamed)), renamed);
});

test("closing tabs selects a neighbor and preserves the last workspace", () => {
  const three = addWorkspaceTab(addWorkspaceTab(readWorkspaceTabs(null), "second"), "third");
  const remaining = closeWorkspaceTab({ ...three, active: "second" }, "second");
  assert.equal(remaining.active, "third");
  const last = closeWorkspaceTab(remaining, "third");
  assert.equal(last.active, originalWorkspace);
  assert.equal(closeWorkspaceTab(last, originalWorkspace), last);
});

test("restoring tab metadata tolerates corrupt and duplicate entries", () => {
  assert.equal(readWorkspaceTabs("{").active, originalWorkspace);
  const restored = readWorkspaceTabs(JSON.stringify({
    tabs: [null, { id: "second", name: "Crypto" }, { id: "second", name: "Duplicate" }], active: "missing"
  }));
  assert.deepEqual(restored, { tabs: [{ id: "second", name: "Crypto" }], active: "second" });
});

test("workspace layouts, studies, drawings and selections restore independently", () => {
  const first = createWorkspace();
  first.active = 1;
  first.tab = "strategies";
  first.panes[1].indicators.push({ kind: "sma", params: [10] });
  first.drawings["market:BTC-USD"] = [{ kind: "level", price: 100 }];
  const second = createWorkspace(true);
  second.layout = 1;
  second.panes[0].symbol = "SPY";
  const storage = new Map([[workspaceKey(originalWorkspace), JSON.stringify(first)], [workspaceKey("second"), JSON.stringify(second)]]);
  assert.deepEqual(readWorkspace(storage.get(workspaceKey(originalWorkspace))), first);
  assert.deepEqual(readWorkspace(storage.get(workspaceKey("second"))), second);
  assert.equal(second.panes[1].indicators.length, 2);
});

test("the legacy single workspace keeps its drawings and BTC selection", () => {
  const legacy = createWorkspace(true);
  delete legacy.version;
  legacy.panes[0].symbol = "SPY";
  legacy.drawings["demo:SPY"] = [{ kind: "level", price: 200 }];
  const restored = readWorkspace(JSON.stringify(legacy));
  assert.equal(restored.active, 1);
  assert.equal(restored.panes[1].source, "market");
  assert.deepEqual(restored.drawings, legacy.drawings);
});

test("the primary strip falls back to a docked tab and restores the same IDs after docking", () => {
  const state = addWorkspaceTab(addWorkspaceTab(readWorkspaceTabs(null), "second"), "third");
  const reordered = moveWorkspaceTab(state, "third", originalWorkspace);
  assert.deepEqual(reordered.tabs.map(tab => tab.id), ["third", originalWorkspace, "second"]);
  assert.deepEqual(moveWorkspaceTab(reordered, "third", null).tabs.map(tab => tab.id), [originalWorkspace, "second", "third"]);
  assert.equal(dockedWorkspaceTabs(reordered, ["third"]).active, originalWorkspace);
  assert.equal(dockedWorkspaceTabs(reordered, ["third", originalWorkspace, "second"]).active, "");
  assert.deepEqual(dockedWorkspaceTabs(reordered, []), reordered);
});
