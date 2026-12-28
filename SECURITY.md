# Security Policy

## Reporting a vulnerability
If you find a security issue in Signal Desk, please report it **privately**
instead of opening a public GitHub issue:

- Use GitHub's private advisory form:
  <https://github.com/sethipher/Signal-Desk/security/advisories/new>

Please include:
- A clear description of the issue and its potential impact.
- Steps to reproduce or a minimal proof of concept.
- Your OS, Electron/Node version, and Python version (if backend-related).

Because Signal Desk is maintained on a best-effort open-source basis, response
times may vary, though security reports are prioritized as soon as possible.

## Supported versions
Only the latest release and the default branch (`main`) receive security fixes.

## In scope
- Electron security boundaries (`contextIsolation`, `sandbox`, preload bridge,
  CSP, IPC validation, external link handling).
- Local credential handling (encryption and storage of optional Alpaca API keys
  in `<userData>/credentials.bin` via Electron `safeStorage`).
- Python backend communication (stdin/stdout JSON-line RPC in
  `python/service.py` and validation in `python/kronos.py`).
- Market data requests, input validation, and CSV parsing.

## Out of scope
- Vulnerabilities in third-party upstream projects or services (TradingView
  Lightweight Charts, Kronos model/weights, PyTorch, Electron, Coinbase, Alpaca,
  or Hugging Face). Please report those directly to their maintainers.
- Issues that require physical access to an already-unlocked user machine with
  equivalent OS permissions.

## Credential hygiene
- Optional Alpaca API keys saved in **Settings → Market Data** are encrypted
  with your OS keyring via Electron `safeStorage` and are never returned in
  plaintext to the renderer.
- If you run from source using environment variables (`APCA_API_KEY_ID` /
  `APCA_API_SECRET_KEY`), never commit them or include them in screenshots,
  issues, or logs.
- If you believe an API key was exposed, revoke and rotate it immediately in
  your provider dashboard.
