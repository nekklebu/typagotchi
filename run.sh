#!/usr/bin/env bash
# ---- Typing Buddy launcher (macOS / Linux) ----------------------
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found on your PATH."
  echo "Install it from https://nodejs.org (or 'brew install node') and run this again."
  exit 1
fi

if [ ! -d "node_modules/electron" ]; then
  echo "First run - installing dependencies, this takes a couple of minutes..."
  npm install
fi

# The global key hook needs Accessibility permission on macOS. The first
# launch will prompt; if it doesn't, add your terminal (or the packaged
# app) under System Settings > Privacy & Security > Accessibility.
exec npm start
