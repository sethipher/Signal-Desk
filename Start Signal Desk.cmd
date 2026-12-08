@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22.12 or later is required to run Vite.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm ci
  if errorlevel 1 goto startup_failed
)
call npm run dev
pause
exit /b

:startup_failed
echo Signal Desk dependencies could not be installed. See the error above.
pause
exit /b 1
