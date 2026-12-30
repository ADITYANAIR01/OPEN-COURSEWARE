#!/usr/bin/env bash
# Pre-generate real video thumbnails (Quick-Look first frames) for the hub UI.
# Thumbnails are cached in data/thumbs/ and served by the hub at /thumb/<path>.
# The server also generates missing thumbnails on demand — this just warms the cache.
# Usage: scripts/thumbs.sh [--force] [--jobs N] [--size PX]
set -euo pipefail
cd "$(dirname "$0")/.."

python3 server/thumbs.py "$@"