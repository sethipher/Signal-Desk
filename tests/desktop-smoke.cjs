const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { app, BrowserWindow, session } = require("electron");

const [profile, url] = process.argv.slice(-2);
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

async function smoke() {
  await app.whenReady();
  const origin = new URL(url).origin;
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^https?:|^wss?:/.test(details.url) && new URL(details.url).origin !== origin });
  });
  await import("../electron/dist/main.js");
  const primary = await until(() => BrowserWindow.getAllWindows()[0], "the primary window");
  await waitFor(primary, '[aria-label="New workspace"]');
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
  await renderer(primary, () => [...document.querySelectorAll("button")].find(button => button.textContent === "Pop out").click());
  const child = await until(() => BrowserWindow.getAllWindows().find(window => window !== primary), "a native pop-out");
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
}

smoke().then(() => app.exit(0), error => { console.error(error); app.exit(1); });
