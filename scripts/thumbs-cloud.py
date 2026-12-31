#!/usr/bin/env python3
"""Regenerate video thumbnails by streaming from the cloud library.

Use where library/ is absent (or unfetched): for every video in
data/manifest.json, ffmpeg grabs a frame at ~10 s (fallback seeks 2/0 —
same policy as server/thumbs.py) straight from the CDN origin, writing
data/thumbs/<rel>.png. Then upload with:

    aws s3 sync data/thumbs/ s3://adityanair-ocw-library/thumb/ --delete

Requires ffmpeg on PATH. Usage: python scripts/thumbs-cloud.py [--workers 6] [--force]
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://opencourseware.adityanair.tech/media/"
THUMBS = ROOT / "data" / "thumbs"


def media_url(rel: str) -> str:
    return BASE + "/".join(urllib.parse.quote(seg) for seg in rel.split("/"))


def grab(rel: str, force: bool = False, size: int = 480) -> bool:
    cache = THUMBS / (rel + ".png")
    if not force and cache.is_file() and cache.stat().st_size > 0:
        return True
    cache.parent.mkdir(parents=True, exist_ok=True)
    url = media_url(rel)
    with tempfile.TemporaryDirectory(prefix="ocwthumb-") as tmp:
        out = Path(tmp) / "frame.png"
        for seek in (10, 2, 0):
            try:
                r = subprocess.run(
                    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", str(seek),
                     "-i", url, "-frames:v", "1", "-vf", f"scale='min({size},iw)':-2",
                     "-q:v", "3", str(out)],
                    capture_output=True, timeout=120,
                )
            except (OSError, subprocess.TimeoutExpired):
                return False
            if r.returncode == 0 and out.is_file() and out.stat().st_size > 0:
                shutil.copyfile(out, cache)
                return True
    return False


def main():
    ap = argparse.ArgumentParser(description="Regenerate thumbnails from the cloud library")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--force", action="store_true", help="regenerate even if cached")
    args = ap.parse_args()
    if not shutil.which("ffmpeg"):
        print("error: ffmpeg not on PATH (install it, e.g. winget install Gyan.FFmpeg)", file=sys.stderr)
        return 2
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text())
    vids = [f["path"] for f in manifest["files"] if f["kind"] == "video"]
    if args.force:
        todo = vids
    else:
        todo = [v for v in vids if not (THUMBS / (v + ".png")).is_file()]
    print(f"thumbs-cloud: {len(todo)}/{len(vids)} videos to grab ({args.workers} workers)")
    t0 = time.time()
    ok = 0
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        for i, done in enumerate(ex.map(lambda v: grab(v, args.force), todo), 1):
            ok += 1 if done else 0
            if i % 25 == 0 or i == len(todo):
                print(f"  {i}/{len(todo)} ({ok} ok) — {time.time() - t0:.0f}s")
    print(f"thumbs-cloud: {ok}/{len(todo)} ok → data/thumbs/ ({time.time() - t0:.0f}s)")
    return 0 if ok >= len(todo) * 0.9 else 1


if __name__ == "__main__":
    raise SystemExit(main())
