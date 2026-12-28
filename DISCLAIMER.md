# Disclaimer & Risk Notice

Signal Desk is free, open-source desktop charting software for cryptocurrencies
and U.S. stocks, with technical indicators, simulated strategy backtests, and
experimental local AI forecasting (Kronos). **It does not connect to a broker
or execute trades.** By downloading, building, or running it, you acknowledge
and accept everything below.

## Not financial advice
Signal Desk, its indicators, strategy backtests, Kronos forecasts, and any
documentation are for educational, informational, and research purposes only.
Nothing here is financial, investment, legal, or tax advice. The authors and
contributors are **not** registered investment advisors, commodity trading
advisors, broker-dealers, or fiduciaries of any kind, and nothing in this
project creates such a relationship.

## Experimental forecasts & simulated backtests
- **Kronos forecasts** are probabilistic model outputs generated locally from
  historical candle data. They are experimental, can be wrong or misleading,
  and do not predict future market prices.
- **Strategy backtests** are simplified historical simulations that do not
  account for real-world execution factors such as slippage, partial fills,
  liquidity, borrowing costs, or taxes. Past performance—real or simulated—does
  not guarantee future results.

## No warranty
The software is provided "AS IS", without warranty of any kind, as stated in the
[LICENSE](./LICENSE). It may contain bugs that cause delayed, missing, or
inaccurate market data, chart rendering issues, indicator or backtest errors,
or unexpected forecast outputs. The authors are not liable for any losses,
damages, or claims arising from its use.

## Your responsibilities
You are solely responsible for:

- Independently verifying any market data, calculations, or signals before
  making any financial decision.
- Complying with all laws and regulations in your jurisdiction.
- Securing your machine and any API keys you enter (for example, Alpaca API
  keys used for U.S. stock history).

## Network & privacy
Signal Desk sends **no** usage data, analytics, or telemetry to the authors.
When you use network features, the app connects directly to:

- **Coinbase Exchange** (public REST & WebSocket API) for crypto candles and
  live trades.
- **Alpaca Markets** (only if you configure your own API keys) for delayed
  U.S. stock historical bars.
- **Hugging Face Hub** (on your first Kronos forecast run, and when checking
  cached weights) to download `NeoQuasar/Kronos-small` and
  `NeoQuasar/Kronos-Tokenizer-base`.

Your optional Alpaca API keys are encrypted locally using your operating
system's credential store (Electron `safeStorage`) and are sent only to
Alpaca's API when loading stock data.

## No affiliation
Signal Desk is an independent project and is **not affiliated with, endorsed
by, or sponsored by** TradingView, Coinbase, Alpaca, or Hugging Face. Your use
of third-party services and models is governed by their own terms and licenses
(see [NOTICE](./NOTICE)).

## Limitation of liability
To the maximum extent permitted by law, the authors and contributors shall not
be liable for any direct, indirect, incidental, special, consequential, or
exemplary damages—including, without limitation, trading or investment losses,
lost profits, or data loss—arising out of or relating to your use of (or
inability to use) this software, even if advised of the possibility of such
damages. Your sole remedy is to stop using the software.

If you do not agree with any of the above, do not use this software.
