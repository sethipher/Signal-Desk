const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { promisify } = require("node:util");
const { app, BrowserWindow, screen, session } = require("electron");

const { SIGNAL_DESK_TEST_PROFILE: profile, SIGNAL_DESK_TEST_URL: url, SIGNAL_DESK_TEST_PHASE: phase } = process.env;
app.setPath("userData", profile);
process.env.VITE_DEV_SERVER_URL = url;

async function until(check, description) {
  const end = Date.now() + 10000;
  do {
    const result = await check();
    if (result) return result;
    await delay(50);
  } while (Date.now() < end);
  throw Error(`Timed out waiting for ${description}`);
}

async function renderer(window, action, ...args) {
  const result = await window.webContents.executeJavaScript(`(() => {
    try { return { value: (${action})(...${JSON.stringify(args)}) }; }
    catch (error) { return { error: error.stack }; }
  })()`).catch(error => { throw Error(`Renderer command failed for ${JSON.stringify(args)}: ${error.message}`); });
  if (result.error) throw Error(`Renderer command failed for ${JSON.stringify(args)}: ${result.error}`);
  return result.value;
}

const waitFor = (window, query) => until(() => renderer(window, selector => !!document.querySelector(selector), query), query);
const click = (window, query) => renderer(window, selector => document.querySelector(selector).click(), query);
const change = (window, query, value) => renderer(window, (selector, selected) => {
  const input = document.querySelector(selector);
  input.value = selected;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}, query, value);

function expectedBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    main: { x: area.x + 16, y: area.y + 18, width: Math.min(area.width - 32, 1050), height: Math.min(area.height - 45, 730) },
    child: { x: area.x + 43, y: area.y + 48, width: Math.min(area.width - 88, 790), height: Math.min(area.height - 80, 590) }
  };
}

function primaryWindow() {
  return BrowserWindow.getAllWindows().find(window => window.id === 1);
}

async function dragTab(window, end, selector = '[role="tab"][aria-selected="true"]') {
  const start = await renderer(window, query => {
    const tab = document.querySelector(query);
    const bounds = tab.getBoundingClientRect();
    return { x: Math.round(bounds.left + bounds.width / 2), y: Math.round(bounds.top + bounds.height / 2) };
  }, selector);
  window.show();
  window.focus();
  await until(() => window.isFocused(), "the dragged tab window receiving input");
  if (process.platform === "win32") {
    const bounds = window.getContentBounds();
    const origin = screen.dipToScreenPoint({ x: bounds.x + start.x, y: bounds.y + start.y });
    const destination = screen.dipToScreenPoint({ x: bounds.x + end.x, y: bounds.y + end.y });
    const handle = window.getNativeWindowHandle();
    const id = handle.length === 8 ? handle.readBigInt64LE() : handle.readInt32LE();
    window.setAlwaysOnTop(true);
    try {
      await promisify(execFile)("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-File", join(__dirname, "windows-tab-drag.ps1"),
        String(id), String(origin.x), String(origin.y), String(destination.x), String(destination.y)
      ], { windowsHide: true, timeout: 10000 });
    } finally {
      if (!window.isDestroyed()) window.setAlwaysOnTop(false);
    }
    return;
  }
  const input = window.webContents.debugger;
  input.attach("1.3");
  const send = event => input.sendCommand("Input.dispatchMouseEvent", event);
  try {
    await send({ type: "mouseMoved", ...start });
    await send({ type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    await send({ type: "mouseMoved", x: start.x, y: start.y + 10, buttons: 1 });
    await waitFor(window, '.workspace-tab[data-dragging="true"]');
    await send({ type: "mouseMoved", ...end, buttons: 1 });
    await send({ type: "mouseReleased", ...end, button: "left", buttons: 0, clickCount: 1 });
  } finally {
    if (!window.isDestroyed() && input.isAttached()) input.detach();
  }
}

async function dragOutside(window) {
  await dragTab(window, { x: 235, y: 210 });
  return until(() => BrowserWindow.getAllWindows().find(child => child !== window), "a window for the dragged tab");
}

async function dragBack(primary, child) {
  const target = primary.getContentBounds();
  const source = child.getContentBounds();
  await dragTab(child, { x: target.x - source.x + 55, y: target.y - source.y + 16 });
  await until(() => child.isDestroyed(), "the dragged tab returning to the original strip");
}

async function checkRestored(primary) {
  const child = await until(() => BrowserWindow.getAllWindows().find(window => window !== primary), "the restored pop-out");
  await waitFor(child, '#charts[data-layout="1"]');
  await waitFor(primary, '[role="tab"][title="Chart 1"][aria-selected="true"]');
  await waitFor(primary, '#charts[data-layout="2"] .pane.active');
  await until(() => primary.isMaximized(), "the restored maximized state");
  assert.deepEqual(primary.getNormalBounds(), expectedBounds().main);
  assert.deepEqual(child.getBounds(), expectedBounds().child);
  assert.equal(await renderer(primary, () => document.querySelector(".pane.active").getAttribute("aria-label")), "Chart 2");
  assert.equal(await renderer(child, () => document.querySelector(".chart-title h3").textContent), "SOL-USD");
  assert.equal(await renderer(child, () => document.querySelector('[data-timeframe="15m"]').getAttribute("aria-pressed")), "true");
  assert.equal(await renderer(child, () => [...document.querySelectorAll(".chart-link-panel input")].every(input => input.checked)), true);
  await dragBack(primary, child);
  await waitFor(primary, '[role="tab"][title="Chart 2"][aria-selected="true"]');
  console.log("Electron session test passed for active charts, group settings, native placement, maximization and pop-out restoration.");
}

async function linkWindows(primary, child) {
  await change(primary, '[aria-label="Data source"]', "demo");
  await change(primary, ".chart-link-panel select", "A");
  await waitFor(primary, ".chart-link-panel fieldset");
  await change(child, ".chart-link-panel select", "A");
  await until(() => renderer(child, () => document.querySelector(".chart-title h3")?.textContent === "BTC-USD"), "group membership aligning the symbol");
  assert.equal(await renderer(child, () => document.querySelector('[data-timeframe="5m"]').getAttribute("aria-pressed")), "true");
  await change(primary, '[aria-label="Crypto markets"]', "SOL-USD");
  await until(() => renderer(child, () => document.querySelector(".chart-title h3")?.textContent === "SOL-USD"), "cross-window symbol sync");
  await renderer(primary, () => document.querySelectorAll(".chart-link-panel input")[1].click());
  await until(() => renderer(child, () => document.querySelector('[data-timeframe="15m"]').getAttribute("aria-pressed") === "true"), "cross-window interval sync");
  await renderer(primary, () => {
    const inputs = document.querySelectorAll(".chart-link-panel input");
    inputs[2].click();
    inputs[3].click();
  });
  await until(() => renderer(child, () => [...document.querySelectorAll(".chart-link-panel input")].every(input => input.checked)), "the four saved channels");
  const readout = () => renderer(child, () => document.querySelector(".readout").textContent);
  const latest = await until(async () => (await readout()).trim(), "the detached chart data");
  const position = await renderer(primary, () => {
    const canvas = document.querySelector('[aria-label="Chart 1"] .plot canvas');
    const box = canvas.getBoundingClientRect();
    return { x: Math.round(box.left + box.width * 0.45), y: Math.round(box.top + box.height * 0.35) };
  });
  primary.focus();
  primary.webContents.sendInputEvent({ type: "mouseMove", ...position });
  await until(async () => (await readout()) !== latest, "the detached chart following crosshair time");
  primary.webContents.sendInputEvent({ type: "mouseMove", x: 1, y: 1 });
  await until(async () => (await readout()).trim() === latest, "the detached crosshair clearing");

  const renderedChart = () => renderer(child, () => {
    const canvas = document.querySelector(".plot canvas");
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0;
    for (let i = 0; i < pixels.length; i += 7) hash = Math.imul(hash, 31) + pixels[i] | 0;
    return hash;
  });
  const beforeZoom = await renderedChart();
  primary.webContents.sendInputEvent({ type: "mouseWheel", ...position, deltaY: 240, deltaX: 0 });
  await until(async () => (await renderedChart()) !== beforeZoom, "the detached chart following the visible date range");
  console.log("Electron chart-link test passed for symbol, interval, crosshair time and visible date range across windows.");
}

async function smoke() {
  await app.whenReady();
  const origin = new URL(url).origin;
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^https?:|^wss?:/.test(details.url) && new URL(details.url).origin !== origin });
  });
  await import("../electron/dist/main.js");
  const primary = await until(primaryWindow, "the primary window");
  await waitFor(primary, '[aria-label="New tab"]');
  if (phase === "restore") {
    await checkRestored(primary);
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  primary.setBounds({ x: area.x + 70, y: area.y + 85, width: area.width - 145, height: area.height - 150 });
  await click(primary, '[aria-label="New tab"]');
  await waitFor(primary, '[role="tab"][title="Chart 2"][aria-selected="true"]');
  await dragTab(primary, { x: 14, y: 18 });
  await until(() => renderer(primary, () => document.querySelector('[role="tab"]').title === "Chart 2"), "the reordered tab");
  await renderer(primary, () => document.querySelector('[role="tab"][title="Chart 2"]').dispatchEvent(
    new KeyboardEvent("keydown", { key: "F2", bubbles: true })
  ));
  await waitFor(primary, '[aria-label="Tab title"]');
  await renderer(primary, () => {
    const input = document.querySelector('[aria-label="Tab title"]');
    input.value = "Crypto";
    input.form.requestSubmit();
  });
  await waitFor(primary, '[role="tab"][title="Crypto"][aria-selected="true"]');
  await renderer(primary, () => document.querySelector('[role="tab"][title="Crypto"]').dispatchEvent(
    new KeyboardEvent("keydown", { key: "F2", bubbles: true })
  ));
  await waitFor(primary, '[aria-label="Tab title"]');
  await renderer(primary, () => {
    const input = document.querySelector('[aria-label="Tab title"]');
    input.value = "Chart 2";
    input.form.requestSubmit();
  });
  await waitFor(primary, '[role="tab"][title="Chart 2"][aria-selected="true"]');
  await click(primary, '[aria-label="Single chart"]');
  await waitFor(primary, '#charts[data-layout="1"]');
  await change(primary, '[aria-label="Data source"]', "demo");
  await change(primary, '[aria-label="Crypto markets"]', "ETH-USD");
  await click(primary, '[data-timeframe="5m"]');
  await until(() => renderer(primary, () => document.querySelector(".chart-title h3")?.textContent === "ETH-USD" &&
    document.querySelector('[data-timeframe="5m"]')?.getAttribute("aria-pressed") === "true"), "the edited workspace");
  await click(primary, '[role="tab"][title="Chart 1"]');
  await waitFor(primary, '#charts[data-layout="2"]');
  await click(primary, '[role="tab"][title="Chart 2"]');
  await waitFor(primary, '#charts[data-layout="1"]');
  const child = await dragOutside(primary);
  await waitFor(child, '[role="tab"][title="Chart 2"]');
  assert.equal(await renderer(child, () => document.querySelector(".chart-title h3").textContent), "ETH-USD");
  assert.equal(await renderer(child, () => document.querySelector('[data-timeframe="5m"]').getAttribute("aria-pressed")), "true");
  assert.equal(await renderer(primary, () => !!document.querySelector('[role="tab"][title="Chart 2"]')), false);

  await change(child, '[aria-label="Crypto markets"]', "SOL-USD");
  await until(() => renderer(child, () => document.querySelector(".chart-title h3")?.textContent === "SOL-USD"), "the detached edit");
  await dragBack(primary, child);
  await waitFor(primary, '[role="tab"][title="Chart 2"][aria-selected="true"]');
  assert.equal(await renderer(primary, () => document.querySelector(".chart-title h3").textContent), "SOL-USD");
  console.log("Electron smoke test passed for workspace switching, pop-out, drag docking and edit preservation.");

  const linked = await dragOutside(primary);
  await waitFor(linked, ".chart-link-panel select");
  await linkWindows(primary, linked);
  await renderer(primary, () => document.querySelector('[aria-label="Chart 2"]').dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await waitFor(primary, '[aria-label="Chart 2"].active');
  primary.setBounds(expectedBounds().main);
  linked.setBounds(expectedBounds().child);
  primary.maximize();
  await until(() => primary.isMaximized(), "maximizing the primary window");
}

smoke().then(() => app.quit(), error => { console.error(error); app.exit(1); });
