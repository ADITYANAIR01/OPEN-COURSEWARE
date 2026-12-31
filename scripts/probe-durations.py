#!/usr/bin/env python3
"""Probe video durations with ffprobe and merge them into data/manifest.json.

Streams each manifest video from the cloud library (ffprobe reads the moov
header only — fast), sets files[].dur (seconds), rewrites the manifest.
scan.py preserves these durations across future rescans. The web UI uses
them for up-next/card duration badges before a video is ever played.

Requires ffprobe on PATH. Usage: python scripts/probe-durations.py [--workers 6]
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
MANIFEST = ROOT / "data" / "manifest.json"


def media_url(rel: str) -> str:
    return BASE + "/".join(urllib.parse.quote(seg) for seg in rel.split("/"))


def probe(rel: str):
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "json", media_url(rel)],
            capture_output=True, timeout=60, text=True,
        )
        dur = float(json.loads(r.stdout)["format"]["duration"])
        return rel, round(dur, 1) if dur > 0 else None
    except Exception:
        return rel, None


def main():
    ap = argparse.ArgumentParser(description="Probe durations into data/manifest.json")
    ap.add_argument("--workers", type=int, default=6)
    args = ap.parse_args()
    if not shutil.which("ffprobe"):
        print("error: ffprobe not on PATH (install ffmpeg, e.g. winget install Gyan.FFmpeg)", file=sys.stderr)
        return 2
    manifest = json.loads(MANIFEST.read_text())
    vids = [f["path"] for f in manifest["files"] if f["kind"] == "video"]
    print(f"probe: {len(vids)} videos, {args.workers} workers")
    t0 = time.time()
    durs = {}
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        for i, (rel, dur) in enumerate(ex.map(probe, vids), 1):
            if dur:
                durs[rel] = dur
            if i % 50 == 0 or i == len(vids):
                print(f"  {i}/{len(vids)} ({len(durs)} ok) — {time.time() - t0:.0f}s")
    for f in manifest["files"]:
        if f["path"] in durs:
            f["dur"] = durs[f["path"]]
    manifest["generatedAt"] = int(time.time())
    tmp = MANIFEST.with_suffix(".tmp.json")
    tmp.write_text(json.dumps(manifest))
    tmp.replace(MANIFEST)
    print(f"probe: {len(durs)}/{len(vids)} durations written → data/manifest.json ({time.time() - t0:.0f}s)")
    return 0 if len(durs) >= len(vids) * 0.9 else 1


if __name__ == "__main__":
    raise SystemExit(main())
