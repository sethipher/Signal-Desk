const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { readFile, mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { extname, join, resolve, sep } = require("node:path");
const { once } = require("node:events");
const electron = require("electron");

const dist = resolve(__dirname, "../dist");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname === "/api/status") {
    response.writeHead(200, { "Content-Type": "application/json" }).end('{"stockConfigured":false}');
    return;
  }
  const file = resolve(dist, `.${url.pathname === "/" ? "/index.html" : url.pathname}`);
  if (!file.startsWith(dist + sep)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { response.writeHead(404).end(); }
});

async function runElectron(profile, url, phase) {
  const child = spawn(electron, [join(__dirname, "desktop-smoke.cjs")], {
    env: { ...process.env, SIGNAL_DESK_TEST_PROFILE: profile, SIGNAL_DESK_TEST_URL: url, SIGNAL_DESK_TEST_PHASE: phase },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: 35000
  });
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  const [code, signal] = await once(child, "close");
  if (code !== 0) throw Error(`Electron smoke test failed during ${phase} (${code ?? signal})`);
}

async function main() {
  const prefix = join(tmpdir(), "signal-desk-smoke-");
  const profile = await mkdtemp(prefix);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/`;
    await runElectron(profile, url, "exercise");
    await runElectron(profile, url, "restore");
  } finally {
    server.close();
    if (profile.startsWith(prefix)) await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
