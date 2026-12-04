@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required for connected market data. Open index.html for offline mode.
  pause
  exit /b 1
)
if not defined SIGNAL_DESK_PORT set SIGNAL_DESK_PORT=8765
echo Open http://127.0.0.1:%SIGNAL_DESK_PORT% in your browser. Keep this window open.
node --env-file-if-exists=.env server.mjs
pause
