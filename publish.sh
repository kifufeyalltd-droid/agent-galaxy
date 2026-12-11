#!/usr/bin/env bash
# publish.sh — regenerate status.json, commit if anything changed, push to GitHub Pages (origin main).
# Run daily by the routine after data/progress.json has been refreshed from the agents' real state.
set -euo pipefail
cd "$(dirname "$0")"
node generate-status.mjs
git add -A
if git diff --cached --quiet; then
  echo "No changes to publish."
  exit 0
fi
git -c user.name="${GIT_AUTHOR_NAME:-Agent Galaxy Bot}" -c user.email="${GIT_AUTHOR_EMAIL:-kifufeyalltd-droid@users.noreply.github.com}" \
  commit -q -m "Update status $(TZ=Asia/Jerusalem date '+%Y-%m-%d %H:%M %Z')"
if ! git remote get-url origin >/dev/null 2>&1; then
  echo "No 'origin' remote configured (GitHub not connected yet). Committed locally only." >&2
  exit 2
fi
git push origin main
echo "Pushed. Live: https://kifufeyalltd-droid.github.io/agent-galaxy/"
