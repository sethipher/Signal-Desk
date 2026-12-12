# Signal Desk

Signal Desk is a local chart workspace for U.S. stocks and crypto. Double-click `Start Signal Desk.cmd` with Node.js 22.12 or later installed, then open [Signal Desk on this computer](http://127.0.0.1:8765). The launcher installs dependencies on the first run and starts Vite. A new workspace opens with live BTC-USD at 15-minute and one-hour intervals.

The frontend uses React, TypeScript, and [TradingView Lightweight Charts™](https://tradingview.github.io/lightweight-charts/). Run `npm ci` once and `npm run dev` to develop locally. Use `npm run build` and then `npm run preview` to test the built app. Close the dev process before starting preview on the same port. Both Vite commands serve the market-data routes. Demo data and CSV imports work without an internet connection while Vite is running. See [NOTICE](NOTICE) for chart library attribution.

Use the top toolbar to choose one, two, or four charts and switch intervals with a single click. Click a chart to select it. The toolbar applies to the selected chart. Each chart has its own symbol, interval, data source, indicators, and strategies. Enter a ticker and press **Go**. Use the mouse wheel to zoom, drag to pan, and **Reset** to return to the latest candles. Drag the candles left to make additional blank space beyond the latest price. **Indicators** and **Strategies** open a panel over the chart. **Full screen** hides the browser chrome when supported. Browser storage keeps the layout and study settings across sessions at the same address.

Use the left toolbar to draw. Select **Trendline** and click two points in the price chart. Select **Horizontal level** or press **Ctrl+J**, then click the desired price. **Esc** cancels and **Undo last drawing** removes the most recent drawing for the active symbol and data source. Completed drawings are shared by panes with the same symbol and source, and remain anchored across timeframes and reloads. If your browser reserves Ctrl+J, use the toolbar button.

## Chart tabs

- Use **+** to open a tab. Double-click a tab or press **F2** to name it. Each tab keeps its chart layout, active chart, tickers, intervals, studies, and drawings.
- To sync charts, select a chart, open **Link charts**, and assign it to a group. Other charts in the same group can be in any workspace or pop-out. Groups sync symbols by default. Turn on interval, crosshair time, or visible date range as needed. Time and date-range sync uses the chart history available in each window.
- Drag tabs along the bar to reorder them. In Electron, drag a tab away from the bar to open it in its own window, then drag the tab onto the main tab bar to put it back. Closing the separate window also returns its tab to the main window.
- On relaunch, Signal Desk restores the tab strip, active charts, and pop-outs, along with window positions, sizes, and maximized or full-screen state. If a saved monitor is unavailable, the window opens on the primary display.

Run `npm test` for the unit suite. Run `npm run build` followed by `npm run test:desktop` to exercise the Electron workflow and relaunch with a disposable profile. On Windows the desktop test briefly uses the mouse in its own test window.

## Market data

- **Demo** candles are simulated. They let you try both markets and all studies offline.
- **Market** streams crypto trades through the public [Coinbase Exchange WebSocket](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels) and refreshes official candles and volume about every 30 seconds from [Coinbase Exchange candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles). The forming candle updates with incoming trade prices. Indicators and backtests use closed candles. **Live** indicates the stream is connected and receiving prices. U.S. stocks use [Alpaca's historical bars API](https://docs.alpaca.markets/us/reference/stockbars) with the consolidated SIP feed requested at least 16 minutes behind real time. Use **Refresh** to request a stock update.
- **CSV** works offline. Set the chart ticker first, then choose **Market data** and import a file with the columns `time,open,high,low,close,volume`. Dates may be YYYY-MM-DD or ISO timestamps with a timezone. The chart uses the candle interval already present in the file. Change the symbol before importing a new file for a different ticker.

For Alpaca, create a local file named `.env` alongside the launcher with these two lines. Replace the placeholders on your machine and restart Vite.

```dotenv
APCA_API_KEY_ID=your_key_id
APCA_API_SECRET_KEY=your_secret_key
```

Keep `.env` private. The Vite market-data middleware reads the keys and sends them only to Alpaca. Saved layouts and drawings use the same browser storage as before when you keep the default address.

## Indicators and strategies

Add any number of instances per chart. Indicators include SMA, EMA, Bollinger Bands, RSI, MACD, and Volume. Moving averages and bands overlay price. RSI, MACD, and Volume have their own scales.

Strategies include EMA crossover, SMA crossover, RSI mean reversion, and range breakout. **Custom entry and exit** lets you mix EMA, range, and RSI signals. Each instance has configurable parameters and fees. A backtest runs independently across the loaded candles and shows return, closed trades, wins, drawdown, and entry and exit markers. The model uses long-only positions with full equity. It evaluates signals at candle close, fills at the next candle's open, and values any final open position at the last close. It includes configurable fees and omits slippage. The workspace runs rule-based backtests. Pine Script and order execution are outside this version.
