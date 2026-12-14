import { ensureVenv, run, VENV_PY } from './python-utils.mjs';

// `npm run py:test` — make sure the venv is present and current, then run pytest
// from python/ so the backend modules import without a PYTHONPATH dance.
try {
  ensureVenv();
  run(VENV_PY, ['-m', 'pytest', 'tests', '-q', ...process.argv.slice(2)]);
} catch (e) {
  console.error('!! Python tests failed:', e.message);
  process.exit(1);
}
