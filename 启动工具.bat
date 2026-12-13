@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   TikTok Keyboard Overlay Studio (1080x1920 30fps)
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18+ first.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies...
  call pnpm install
  if errorlevel 1 (
    echo [ERROR] Failed to install dependencies.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [INFO] Building frontend...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting local server at http://localhost:3456 ...
echo [INFO] Browser will open automatically. Keep this window open while using the tool.
echo.

node server\index.mjs --open
if errorlevel 1 (
  echo.
  echo [ERROR] Server stopped with an error.
  pause
)
