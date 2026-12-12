import assert from "node:assert/strict";
import test from "node:test";
import { containsPoint, fitWindow, restoreWindowBounds } from "../electron/window-placement.ts";
import { isTabDragPoint, isWorkspaceId } from "../src/desktop-workspaces.ts";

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

test("a tab drag can leave the window but requires finite coordinates", () => {
  assert.equal(isTabDragPoint({ x: -1500, y: 40 }), true);
  assert.equal(isTabDragPoint({ x: Infinity, y: 40 }), false);
  assert.equal(isTabDragPoint({ x: "12", y: 40 }), false);
});

test("saved geometries keep their monitor or move to the primary display when disconnected", () => {
  const primary = { x: 0, y: 0, width: 1600, height: 900 };
  const secondary = { x: -1000, y: -100, width: 1000, height: 760 };
  const saved = { x: -990, y: -75, width: 900, height: 600 };
  assert.deepEqual(restoreWindowBounds(saved, primary, [secondary]), saved);
  assert.deepEqual(restoreWindowBounds(saved, primary, []), { x: 350, y: 150, width: 900, height: 600 });
  assert.deepEqual(restoreWindowBounds({ ...saved, x: -50 }, primary, [secondary]), { x: 0, y: 0, width: 900, height: 600 });
});
