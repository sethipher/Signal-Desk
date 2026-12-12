import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWindowSession, writeWindowSession } from "../electron/window-session.ts";

const main = { bounds: { x: 0, y: 10, width: 1280, height: 720 }, mode: "maximized" };
const detached = { id: "workspace-original", window: { bounds: { x: -700, y: 80, width: 640, height: 600 }, mode: "fullscreen" } };

function profile(t) {
  const directory = mkdtempSync(join(tmpdir(), "signal-desk-unit-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, "workspace-windows.json");
}

test("window sessions round-trip geometry, mode and detached membership", t => {
  const file = profile(t);
  const state = { version: 1, main, detached: [detached] };
  writeWindowSession(file, state);
  assert.deepEqual(readWindowSession(file), state);
  writeWindowSession(file, { ...state, detached: [] });
  assert.deepEqual(readWindowSession(file), { ...state, detached: [] });
});

test("missing, corrupt and unsupported session data start safely", t => {
  const file = profile(t);
  const initial = { version: 1, detached: [] };
  assert.deepEqual(readWindowSession(file), initial);
  writeFileSync(file, "{");
  assert.deepEqual(readWindowSession(file), initial);
  writeFileSync(file, JSON.stringify({ version: 2, main }));
  assert.deepEqual(readWindowSession(file), initial);
});

test("window restore skips bad windows and duplicate workspace IDs", t => {
  const file = profile(t);
  writeFileSync(file, JSON.stringify({
    version: 1, main, detached: [
      null, { id: "bad", window: detached.window }, detached, detached,
      { id: "a4e238cd-7df1-48f5-82ac-bba03cf0de8d", window: { bounds: { x: 10, y: 10, width: 500 } } }
    ]
  }));
  assert.deepEqual(readWindowSession(file), { version: 1, main, detached: [detached] });
});
