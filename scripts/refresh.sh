#!/usr/bin/env bash
# Re-scan the library and print a status summary.
# Usage: scripts/refresh.sh
set -euo pipefail
cd "$(dirname "$0")/.."

python3 server/scan.py

echo "---"
# Nudge a running hub server to pick up the new manifest (if any).
if curl -s -o /dev/null -m 2 http://127.0.0.1:8765/api/health 2>/dev/null; then
  curl -s -m 5 -X POST http://127.0.0.1:8765/api/rescan >/dev/null && echo "hub server: manifest refreshed"
else
  echo "hub server: not running (start with: python3 server/serve.py)"
fi