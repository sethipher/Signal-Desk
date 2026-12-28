<div align="center">

<img src="resources/tray.png" alt="Signal Desk" width="108" />

# Signal Desk

**A free, open-source TradingView alternative desktop charting app for U.S. stocks and crypto—with indicators, strategy backtesting, and local Kronos AI forecasting.**

A TradingView-style candlestick charting workspace built with Electron, React, TypeScript, [TradingView Lightweight Charts™](https://www.tradingview.com/), and a local PyTorch backend running Kronos.

[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1)](LICENSE)
&nbsp;[![CI](https://github.com/sethipher/Signal-Desk/actions/workflows/ci.yml/badge.svg)](https://github.com/sethipher/Signal-Desk/actions/workflows/ci.yml)
&nbsp;[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)](#getting-started)
&nbsp;[![Status: beta](https://img.shields.io/badge/status-beta-F59E0B)](DISCLAIMER.md)
&nbsp;[![Price: free](https://img.shields.io/badge/Price-free-EC4899)](#license)
<br />
<br />
<a href="../../releases/latest"><img src="https://img.shields.io/badge/Download%20for%20Windows-Signal%20Desk-2563EB?style=for-the-badge&logo=windows&logoColor=white" alt="Download Signal Desk" /></a>
</div>

> **Disclaimer:** Signal Desk is for educational and research purposes only. Nothing in this app—including Kronos forecasts or strategy backtests—is financial, investment, or trading advice. Signal Desk is not affiliated with TradingView, Coinbase, or Alpaca.

## Features

- **Charting & Layouts:** Single, split (2), or quad (4) chart panes with independent symbols, intervals (`1s`–`1D`), data sources, indicators, and strategies.
- **Drawing Tools:** Trendlines and horizontal levels (`Alt+J`), undo, and persistent per-symbol drawings synced across timeframes and reloads.
- **Indicators:** SMA, EMA (multi-line with per-line styling and visibility), Bollinger Bands, RSI, MACD, and Volume.
- **Strategy Backtests:** EMA crossover, SMA crossover, RSI mean reversion, range breakout, and custom entry/exit rules with configurable fees.
- **Local Kronos Forecasts:** Run `NeoQuasar/Kronos-small` locally via Python/PyTorch directly inside the chart:
  - Sticky forecasts anchored on the run candle so you can watch live price play out against the projection.
  - Deterministic input-seeded runs by default (toggleable for fresh random samples).
  - Tunable **Forecast bars** (`1–24`), **Context candles** (`128–512`), **Samples** (`1–16`), **Temperature**, **Top-p**, **Include forming candle**, and overlay display via the forecast toolbar gear (or **Settings → General → Configure**).
  - Dashed/dotted projected continuations for active line indicators (`SMA`, `EMA`, `BOLL`, `RSI`, `MACD`) across the forecast horizon.
  - *First run downloads `NeoQuasar/Kronos-small` and `NeoQuasar/Kronos-Tokenizer-base` from Hugging Face Hub and caches them locally (requires an internet connection the first time).*

## Getting Started

Requires **Node.js 22.12+** (and Python for local Kronos forecasts — `npm run predev` sets up `python/.venv`).

```bash
npm ci
npm run dev      # starts Vite on localhost:3000 and launches Electron
```

Other useful commands:

```bash
npm run typecheck
npm run build    # typecheck + build renderer and Electron entry
npm run preview  # serve built renderer (stop dev server first if sharing port)
```

## Market Data

- **Demo:** Simulated candles for offline testing of markets, indicators, backtests, and forecasts.
- **Market (Crypto):** Live trades via the public [Coinbase Exchange WebSocket](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels) reconciled with [Coinbase Exchange REST candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles). No API keys required.
- **Market (U.S. Stocks):** Historical bars via [Alpaca Markets](https://docs.alpaca.markets/us/reference/stockbars) (SIP feed delayed ~16 minutes). Open **Settings → Market Data** (gear icon in the right sidebar) to enter your own Alpaca API keys—they are encrypted locally using your OS keyring. *(Developers can alternatively set `APCA_API_KEY_ID` and `APCA_API_SECRET_KEY` as environment variables; see [.env.example](.env.example).)*

- **CSV:** Works offline with columns `time,open,high,low,close,volume` (`YYYY-MM-DD` or ISO timestamps).

Keep `.env` private and never commit API keys.

## Credits & Attributions

See [NOTICE](NOTICE) for full third-party attributions (also available inside the app via the **`?`** button in the right sidebar).

- **[TradingView Lightweight Charts™](https://www.tradingview.com/)** — charting library (Apache License 2.0)
- **[Kronos](https://huggingface.co/NeoQuasar/Kronos-small)** — local forecasting model (`NeoQuasar/Kronos-small` & `NeoQuasar/Kronos-Tokenizer-base`)
- **[Coinbase Exchange](https://docs.cdp.coinbase.com/exchange/docs/welcome)** & **[Alpaca Markets](https://alpaca.markets/)** — market data APIs

## License

Signal Desk is licensed under the [MIT License](LICENSE). Third-party libraries and models remain governed by their own licenses (see [NOTICE](NOTICE)). See [DISCLAIMER.md](DISCLAIMER.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for project policies.
