# Repository Guidelines

## Project Structure & Module Organization

- `src/main.tsx` mounts the React app (`src/App.tsx`). `src/components/chart/Chart.tsx` handles Lightweight Charts rendering and drawing interactions, `src/Studies.tsx` handles study controls, and `src/components/` holds the top bar, sidebars, settings modal, and overlays.
- `src/model.ts` defines workspace state and persistence. `src/useMarket.ts` manages chart data and live updates. `src/lib/engine.js` implements indicators and backtests, with types in `src/lib/engine.d.ts`. `electron/system/market-api.ts` serves market data via Electron IPC.
- `electron/main.ts` is the desktop entry point. Shared styles live in `src/styles/desk.css` and `src/styles/index.css`. Build output lands in `dist/` and `electron/dist/`.

## Build, Test, and Development Commands

Use Node.js 22.12 or newer.

- `npm ci` installs dependencies from the lockfile.
- `npm run dev` starts Vite on `localhost:3000` and launches Electron. `npm start` runs the same workflow.
- `npm run typecheck` checks TypeScript without emitting files.
- `npm run build` runs the type checker and builds the renderer and Electron entry.
- `npm run preview` serves the built renderer with market-data routes. Stop the dev server first when both use the same port.

## Coding Style & Naming Conventions

Match the file's indentation. For example, `src/main.tsx` uses tabs and `src/components/chart/Chart.tsx` uses two spaces. Use PascalCase for React components and types, camelCase for functions and variables, and `use` prefixes for hooks. Preserve strict TypeScript and update `src/lib/engine.d.ts` when changing the engine's public API. The project has no configured formatter or linter.

## Testing Guidelines

There is no configured automated test runner or coverage threshold. Run `npm run build` and smoke-test affected workflows in Electron. Use Demo data for repeatable chart checks, and reload to verify changes to saved layouts, studies, or drawings.

## Commit & Pull Request Guidelines

Git history uses both plain subjects and prefixes such as `feat:`. Prefer short, descriptive subjects. In pull requests, summarize the visible changes, list the checks you ran, link related issues when available, and include screenshots for UI changes.

## Local Configuration

Keep Alpaca credentials in the ignored `.env` file. Demo data and CSV imports work without credentials.

## Protected / Vendored Files

- Do **not** modify files inside `python/model/` (vendored upstream Kronos model code, including `python/model/kronos.py`). Implement wrappers, validation, sampling aggregation, quantile/band computation, and other extensions in `python/kronos.py` instead.
