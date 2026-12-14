import { ensureVenv } from './python-utils.mjs';

try {
  ensureVenv();
  console.log('>> Python backend ready.');
} catch (e) {
  // No interpreter on PATH is a soft failure: let the UI come up so you can
  // still see the app, backend just won't run. Any other error (a pip install
  // that started and failed) is hard — exit non-zero so `npm run dev` STOPS
  // instead of launching against a half-built venv and looking broken.
  const noPython = /No Python 3 interpreter/.test(e.message);
  console.error('!! Python setup failed:', e.message);
  if (noPython) {
    console.error('   Install Python 3.10+ from https://python.org; the trading backend\n' +
      '   will not start until it is available. Launching UI only.');
    process.exit(0);
  }
  console.error('   Dependencies did not install cleanly. Fix the error above and re-run;\n' +
    '   the venv is left un-stamped so the next run retries the install.');
  process.exit(1);
}
