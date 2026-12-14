// Compiles the Python service into a single self-contained executable with
// PyInstaller, for electron-builder to ship as an unpacked resource.
// Output: python/dist/signaldesk-service(.exe)
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ensureVenv, run, VENV_PY, PY_DIR } from './python-utils.mjs';

ensureVenv();

console.log('>> Installing PyInstaller');
run(VENV_PY, ['-m', 'pip', 'install', 'pyinstaller>=6.6,<7', '--disable-pip-version-check']);

console.log('>> Cleaning previous build');
for (const d of ['build', 'dist']) {
  const p = join(PY_DIR, d);
  if (existsSync(p)) rmSync(p, { recursive: true, force: true });
}

console.log('>> Running PyInstaller (this takes ~60)');
run(VENV_PY, [
  '-m', 'PyInstaller',
  '--noconfirm',
  '--onedir',  // one directory s
  '--name', 'signaldesk-service',
  '--console', // stdio is the transport — must not be windowed
  '--hidden-import', 'db',
  '--hidden-import', 'trader',
  '--hidden-import', 'copy_engine',
  '--collect-submodules', 'httpx',
  '--collect-submodules', 'websockets',
  'service.py'
]);

const exe = process.platform === 'win32'
  ? 'signaldesk-service.exe'
  : 'signaldesk-service';
const out = join(PY_DIR, 'dist', 'signaldesk-service', exe);
if (!existsSync(out)) {
  console.error('!! PyInstaller did not produce', out);
  process.exit(1);
}
console.log('>> OK \u2014 backend bundled at', out);
