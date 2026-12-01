#!/usr/bin/env bash
# Starts the FLAMES bot in the background. Runs automatically every time the Codespace starts.
cd "$(dirname "$0")/.." || exit 1

pkill -f "node bot.js" 2>/dev/null || true

if [ -z "$TELEGRAM_BOT_TOKEN" ]; then
  echo "TELEGRAM_BOT_TOKEN is not set."
  echo "Add it under repo Settings > Secrets and variables > Codespaces, then run: bash .devcontainer/start.sh"
  exit 0
fi

nohup node bot.js >> bot.log 2>&1 &
echo "FLAMES bot started (logs: bot.log)"
