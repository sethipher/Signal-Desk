# Contributing to Signal Desk

Thanks for taking an interest in Signal Desk! Bug reports, documentation fixes,
UI polish, indicators, and forecasting improvements are all welcome.

## Ways to contribute
- **Report a bug:** Open an issue with your OS, Node/Python versions, steps to
  reproduce, and screenshots or console logs if relevant.
- **Suggest a feature or fix:** Open an issue first for larger changes so we can
  agree on scope before you spend time building it.
- **Submit a pull request:** Fork the repo, create a branch, make a focused
  change, and open a PR describing what changed and how you tested it.

## Local setup
Requires **Node.js 22.12+** (and Python for local Kronos forecasts).

```bash
npm ci
npm run dev
```

- `npm run predev` sets up `python/.venv` automatically for the Kronos backend.
- **Demo** data and **CSV** imports work completely offline.
- **Crypto (Coinbase)** works live with no API keys.
- **U.S. Stocks (Alpaca)** is optional—add your own keys in **Settings →
  Market Data** (or via `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY`). Never commit
  `.env` or real API keys.

## Code guidelines
- Preserve strict TypeScript and match the indentation style of the file you are
  editing.
- Update `src/lib/engine.d.ts` whenever you change public APIs in
  `src/lib/engine.js`.
- **Do not modify files inside `python/model/`** (vendored upstream Kronos
  code). Put wrappers, validation, sampling, and aggregation logic in
  `python/kronos.py`.
- Keep Electron IPC handlers in `electron/ipc.ts` validated (including checking
  `event.senderFrame === event.sender.mainFrame` where applicable) and avoid
  exposing raw secrets to the renderer.
- Keep commit messages short and descriptive (plain subjects or `feat:` /
  `fix:` prefixes).

## Before opening a PR
There is no automated test suite configured yet. Please run:

```bash
npm run build
```

Then smoke-test the affected workflow in Electron:
- Use **Demo** data for repeatable chart, indicator, backtest, and forecast
  checks.
- Reload the window to verify persistence if you changed saved layouts,
  drawings, studies, or settings.
- Include screenshots or a short clip for visible UI changes.

## Security issues
Please **do not** open a public issue for security vulnerabilities. See
[SECURITY.md](./SECURITY.md).

## License
By contributing to Signal Desk, you agree that your contributions will be
licensed under the project's [MIT License](./LICENSE).
