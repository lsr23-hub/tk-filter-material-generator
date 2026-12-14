#!/bin/bash
set -e
cd "$(dirname "$0")"

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

echo "=================================================="
echo "  TikTok Keyboard Overlay Studio (1080x1920 30fps)"
echo "=================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js not found. Please install Node.js 18+ first."
  read -n 1 -s -r -p "Press any key to exit..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[INFO] Installing dependencies..."
  if command -v pnpm >/dev/null 2>&1; then
    pnpm install
  else
    npm install
  fi
fi

if [ ! -f "dist/index.html" ]; then
  echo "[INFO] Building frontend..."
  if command -v pnpm >/dev/null 2>&1; then
    pnpm run build
  else
    npm run build
  fi
fi

echo "[INFO] Starting local server at http://localhost:3456 ..."
echo "[INFO] Browser will open automatically. Keep this window open while using the tool."
echo ""

node server/index.mjs --open
