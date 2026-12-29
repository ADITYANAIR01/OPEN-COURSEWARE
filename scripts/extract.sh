#!/usr/bin/env bash
# Extract downloaded course-material ZIPs into sibling site/ folders so their
# lecture notes / PDFs become browsable inside the hub, then re-scan.
# Safe to re-run: already-extracted folders are skipped.
# Usage: scripts/extract.sh
set -euo pipefail
cd "$(dirname "$0")/.."

shopt -s nullglob
count=0
for z in library/*/*/materials/*.zip library/*/*.zip; do
  [ -f "$z" ] || continue
  d="$(dirname "$z")/site"
  if [ -d "$d" ]; then
    continue
  fi
  echo "extract: $z → $d"
  mkdir -p "$d"
  if unzip -q -o "$z" -d "$d"; then
    count=$((count + 1))
  else
    echo "  !! failed (partial download?): $z" >&2
  fi
done

echo "extracted $count archive(s)"
python3 server/scan.py