const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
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

function popOut(window) {
  return renderer(window, () => [...document.querySelectorAll("button")].find(button => button.textContent === "Pop out").click());
}

async function dragOutside(window) {
  const nativeCursor = screen.getCursorScreenPoint;
  const area = screen.getPrimaryDisplay().workArea;
  window.setBounds({ x: area.x, y: area.y, width: Math.floor(area.width * 0.65), height: Math.floor(area.height * 0.75) });
  screen.getCursorScreenPoint = () => ({ x: area.x + area.width - 10, y: area.y + area.height - 10 });
  try {
    await renderer(window, () => {
      const tab = document.querySelector('[role="tab"][aria-selected="true"]');
      const dataTransfer = new DataTransfer();
      tab.dispatchEvent(new DragEvent("dragstart", { dataTransfer, bubbles: true }));
      tab.dispatchEvent(new DragEvent("dragend", { dataTransfer, bubbles: true }));
    });
    return await until(() => BrowserWindow.getAllWindows().find(child => child !== window), "a window for the dragged tab");
  } finally {
    screen.getCursorScreenPoint = nativeCursor;
  }
}

async function checkRestored(primary) {
  const child = await until(() => BrowserWindow.getAllWindows().find(window => window !== primary), "the restored pop-out");
  await waitFor(child, '#charts[data-layout="1"]');
  await waitFor(primary, '[role="tab"][title="Workspace 1"][aria-selected="true"]');
  await waitFor(primary, '#charts[data-layout="2"] .pane.active');
  await until(() => primary.isMaximized(), "the restored maximized state");
  assert.deepEqual(primary.getNormalBounds(), expectedBounds().main);
  assert.deepEqual(child.getBounds(), expectedBounds().child);
  assert.equal(await renderer(primary, () => document.querySelector(".pane.active").getAttribute("aria-label")), "Chart 2");
  assert.equal(await renderer(child, () => document.querySelector(".chart-title h3").textContent), "SOL-USD");
  assert.equal(await renderer(child, () => document.querySelector('[data-timeframe="15m"]').getAttribute("aria-pressed")), "true");
  assert.equal(await renderer(child, () => [...document.querySelectorAll(".chart-link-panel input")].every(input => input.checked)), true);
  await renderer(child, () => [...document.querySelectorAll("button")].find(button => button.textContent === "Dock workspace").click());
  await until(() => child.isDestroyed(), "the restored window docking");
  await waitFor(primary, '[role="tab"][title="Workspace 2"][aria-selected="true"]');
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
  await waitFor(primary, '[aria-label="New workspace"]');
  if (phase === "restore") {
    await checkRestored(primary);
    return;
  }
  await click(primary, '[aria-label="New workspace"]');
  await waitFor(primary, '[role="tab"][title="Workspace 2"][aria-selected="true"]');
  await click(primary, '[aria-label="Single chart"]');
  await waitFor(primary, '#charts[data-layout="1"]');
  await change(primary, '[aria-label="Data source"]', "demo");
  await change(primary, '[aria-label="Crypto markets"]', "ETH-USD");
  await click(primary, '[data-timeframe="5m"]');
  await until(() => renderer(primary, () => document.querySelector(".chart-title h3")?.textContent === "ETH-USD" &&
    document.querySelector('[data-timeframe="5m"]')?.getAttribute("aria-pressed") === "true"), "the edited workspace");
  await click(primary, '[role="tab"][title="Workspace 1"]');
  await waitFor(primary, '#charts[data-layout="2"]');
  await click(primary, '[role="tab"][title="Workspace 2"]');
  await waitFor(primary, '#charts[data-layout="1"]');
  const child = await dragOutside(primary);
  await waitFor(child, ".detached-workspace-name");
  assert.equal(await renderer(child, () => document.querySelector(".chart-title h3").textContent), "ETH-USD");
  assert.equal(await renderer(child, () => document.querySelector('[data-timeframe="5m"]').getAttribute("aria-pressed")), "true");
  await waitFor(primary, '[aria-label="Focus window for Workspace 2"]');
  assert.equal(await renderer(primary, () => !!document.querySelector('[role="tab"][title="Workspace 2"]')), false);

  await change(child, '[aria-label="Crypto markets"]', "SOL-USD");
  await until(() => renderer(child, () => document.querySelector(".chart-title h3")?.textContent === "SOL-USD"), "the detached edit");
  const id = new URL(child.webContents.getURL()).searchParams.get("workspace");
  await renderer(primary, workspace => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("application/x-signal-desk-workspace", workspace);
    document.querySelector(".workspace-strip").dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
  }, id);
  await until(() => child.isDestroyed(), "the docked pop-out closing");
  await waitFor(primary, '[role="tab"][title="Workspace 2"][aria-selected="true"]');
  assert.equal(await renderer(primary, () => document.querySelector(".chart-title h3").textContent), "SOL-USD");
  console.log("Electron smoke test passed for workspace switching, pop-out, drag docking and edit preservation.");

  await popOut(primary);
  const linked = await until(() => BrowserWindow.getAllWindows().find(window => window !== primary), "the second pop-out");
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
