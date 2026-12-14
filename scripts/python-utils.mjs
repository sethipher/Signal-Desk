import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = dirname(__dirname);
export const PY_DIR = join(ROOT, 'python');
export const VENV = join(PY_DIR, '.venv');
export const VENV_PY = process.platform === 'win32'
  ? join(VENV, 'Scripts', 'python.exe')
  : join(VENV, 'bin', 'python');

// windows       - python/.venv/Scripts/python.exe
// linux/macos   - python/.venv/bin/python

const isWin = process.platform === 'win32';

export function run(cmd, args, opts = {}) {
  const display = `${cmd} ${args.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}`;
  console.log(`> ${display}`);
  const r = spawnSync(cmd, args, {
    stdio: 'inherit',
    cwd: PY_DIR,
    shell: false,
    ...opts,
  });
  if (r.error) {
    throw new Error(`${cmd} could not be spawned: ${r.error.message}`);
  }
  if (r.status !== 0) {
    throw new Error(`${display} failed with exit code ${r.status}`);
  }
}

export function tryCmd(cmd, args) {
  try {
    const r = spawnSync(cmd, args, {
      stdio: 'ignore',
      shell: false,
      windowsHide: true,
    });
    return !r.error && r.status === 0;
  } catch {
    return false;
  }
}

let _systemPy = null;
export function findSystemPython() {
  if (process.env.SIGNALDESK_PYTHON) {
    const executable = process.env.SIGNALDESK_PYTHON;
    if (!tryCmd(executable, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))'])) {
      throw new Error(`SIGNALDESK_PYTHON is not a working Python 3.10+ interpreter: ${executable}`);
    }
    return executable;
  }
  if (_systemPy) return _systemPy;
  const candidates = isWin
    ? [
        { cmd: 'py', args: ['-3', '--version'], spawnAs: 'py' },
        { cmd: 'python', args: ['--version'], spawnAs: 'python' },
        { cmd: 'python3', args: ['--version'], spawnAs: 'python3' },
      ]
    : [
        { cmd: 'python3', args: ['--version'], spawnAs: 'python3' },
        { cmd: 'python', args: ['--version'], spawnAs: 'python' },
      ];
  for (const c of candidates) {
    const prefix = c.spawnAs === 'py' ? ['-3'] : [];
    if (tryCmd(c.cmd, [...prefix, '-c', 'import sys; sys.exit(sys.version_info < (3, 10))'])) {
      _systemPy = c.spawnAs;
      return _systemPy;
    }
  }
  throw new Error(
    'No Python 3 interpreter found on PATH. Install Python 3.10+ from https://python.org and try again.',
  );
}

export function systemPyPrefix() {
  return findSystemPython() === 'py' ? ['-3'] : [];
}

const REQ_FILES = ['requirements.txt', 'requirements-dev.txt'];
const STAMP = join(VENV, '.deps-stamp');

function presentReqFiles() {
  return REQ_FILES.filter((f) => existsSync(join(PY_DIR, f)));
}

// Fingerprint of the requirements files. Editing a requirements file changes the
// hash, which is what triggers the next reinstall.
function reqHash() {
  const h = createHash('sha256');
  for (const f of presentReqFiles()) {
    h.update(f);
    h.update(readFileSync(join(PY_DIR, f)));
  }
  return h.digest('hex');
}

export function ensureVenv({ force = false } = {}) {
  if (!existsSync(VENV_PY) || force) {
    const sys = findSystemPython();
    console.log('>> Creating Python venv at python/.venv');
    run(sys, [...systemPyPrefix(), '-m', 'venv', '.venv']);
  }
  if (!existsSync(VENV_PY)) {
    throw new Error(`venv created but no interpreter at ${VENV_PY}`);
  }
  // Skip the (slow) reinstall only when BOTH hold:
  //  - requirements haven't changed since the last successful install (stamp), and
  //  - the venv can actually import the runtime deps right now.
  // The stamp alone can go stale (corrupted/half-built venv still has a matching
  // stamp); the import probe re-validates reality so a broken venv self-heals.
  const want = reqHash();
  const depsOk = tryCmd(VENV_PY, ['-c', 'import httpx, websockets, pydantic, dotenv, py_clob_client, cryptography, pytest']);
  if (!force && depsOk && existsSync(STAMP) && readFileSync(STAMP, 'utf8').trim() === want) {
    return;
  }
  console.log('>> Installing Python deps into venv (~30s)');
  if (!tryCmd(VENV_PY, ['-m', 'pip', '--version'])) {
    run(VENV_PY, ['-m', 'ensurepip', '--upgrade']);
  }
  run(VENV_PY, ['-m', 'pip', 'install', '--upgrade', 'pip', 'wheel', '--disable-pip-version-check']);
  for (const f of presentReqFiles()) {
    run(VENV_PY, ['-m', 'pip', 'install', '-r', f, '--disable-pip-version-check']);
  }
  // Written only after every install succeeds, so an interrupted run retries.
  writeFileSync(STAMP, want);
}
