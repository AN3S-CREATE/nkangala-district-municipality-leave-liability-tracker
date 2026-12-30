@echo off
setlocal
cd /d "%~dp0"
echo NKANGALA Leave Liability Tracker - local standalone startup
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ is required. Install from https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 20 (
  echo [ERROR] Node.js 20+ is required. Detected:
  node -v
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing dependencies (first run)...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] Dependency install failed.
    pause
    exit /b 1
  )
)

if exist dist\index.html (
  echo Found existing dist build. Starting local server...
  echo URL: http://127.0.0.1:4173
  call npm run start:dist
) else (
  echo No dist build found. Seeding, building, then starting local server...
  echo URL (after build): http://127.0.0.1:4173
  call npm run start
)

if errorlevel 1 (
  echo.
  echo [ERROR] Startup failed. If port 4173 is in use, stop the other process or run:
  echo   npm run serve -- --port 4174
  pause
  exit /b 1
)
