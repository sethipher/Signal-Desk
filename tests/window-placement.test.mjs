import assert from "node:assert/strict";
import test from "node:test";
import { containsPoint, fitWindow } from "../electron/window-placement.ts";
import { isWorkspaceId } from "../src/desktop-workspaces.ts";

test("drag hit testing supports a secondary monitor with negative coordinates", () => {
  const bounds = { x: -1000, y: -200, width: 1000, height: 900 };
  assert.equal(containsPoint(bounds, { x: -990, y: -30 }), true);
  assert.equal(containsPoint(bounds, { x: 0, y: -30 }), false);
  assert.equal(containsPoint(bounds, { x: -990, y: 700 }), false);
});

test("a pop-out fits within the destination display work area", () => {
  const display = { x: -1000, y: 0, width: 1000, height: 760 };
  const bounds = fitWindow({ x: -50, y: 740, width: 1200, height: 600 }, display);
  assert.deepEqual(bounds, { x: -1000, y: 160, width: 1000, height: 600 });
});

test("the desktop bridge accepts only generated workspace identifiers", () => {
  assert.equal(isWorkspaceId("workspace-original"), true);
  assert.equal(isWorkspaceId("a4e238cd-7df1-48f5-82ac-bba03cf0de8d"), true);
  assert.equal(isWorkspaceId("../../another-window"), false);
  assert.equal(isWorkspaceId(null), false);
});
