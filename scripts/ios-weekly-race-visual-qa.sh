#!/usr/bin/env bash
# Manual + semi-automated iOS Simulator pass for weekly race map / timeline visuals.
# Run on macOS from the fitness-battle worktree (e.g. ~/Documents/fitness-battle).
set -euo pipefail

BRANCH="${BRANCH:-cursor/weekly-race-finish-027d}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Sync $BRANCH"
git fetch origin "$BRANCH"
git checkout "$BRANCH"
git pull origin "$BRANCH"

echo "==> Install"
pnpm install

echo "==> Metro (background)"
lsof -ti:8081 | xargs kill -9 2>/dev/null || true
(
  cd apps/mobile
  export RCT_METRO_PORT=8081
  npx expo start --host lan --port 8081 --clear
) &
METRO_PID=$!
trap 'kill "$METRO_PID" 2>/dev/null || true' EXIT

sleep 5

echo "==> Build & launch iOS Simulator"
cd apps/mobile
npx expo run:ios --simulator

echo ""
echo "Manual checklist (record with QuickTime / simctl):"
echo "  A. Compete → running/cycling → 4D map: dim baseline, gold finish pill, gold trail on select, Race overview frames start→finish"
echo "  B. Field timeline: Replay, teal/red scrubber dots, scrub updates map/standings"
echo "  C. Week recap results: featured activity route (if available)"
echo "Optional screenshot: xcrun simctl io booted screenshot /tmp/weekly-race-qa.png"