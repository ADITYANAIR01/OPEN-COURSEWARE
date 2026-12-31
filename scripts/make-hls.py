#!/usr/bin/env python3
"""Transcode library videos to HLS (single 360p rendition, ~6 s segments).

Pipeline (Phase ⑤ stretch, proven on a sample in iter 22):
  source mp4 (local library/ or the cloud origin)
    -> hls-out/<rel-noext>/ {master.m3u8, seg-000.ts, ...}   (local, gitignored)
    -> s3://adityanair-ocw-library/hls/<rel-noext>/           (--upload)
    -> entry in data/hls.json {videoPath: hlsDir}             (player prefers HLS when present)

Encoding: libx264 ultrafast CRF 28, AAC passthrough re-encode at 96k —
lecture slides stay legible at 360p (the source resolution) at ~1/3 the
bitrate of the 300k mp4s, and adaptive switching can be added later by
emitting more renditions into the same master playlist.

Usage:
  python scripts/make-hls.py                      # next unconverted videos (limit 5)
  python scripts/make-hls.py --limit 1 --upload   # one sample + S3 sync
  python scripts/make-hls.py --all --upload       # full library (hours; resumable)
Requires ffmpeg on PATH; --upload needs AWS CLI + a profile (AWS_PROFILE env or --profile).
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://opencourseware.adityanair.tech/media/"
HLS_OUT = ROOT / "hls-out"
LIB = ROOT / "library"
HLS_JSON = ROOT / "data" / "hls.json"
LIB_BUCKET = "adityanair-ocw-library"


def load_hls_map() -> dict:
    try:
        return json.loads(HLS_JSON.read_text()).get("hls", {})
    except (OSError, ValueError):
        return {}


def save_hls_map(m: dict):
    HLS_JSON.write_text(json.dumps({"generatedAt": int(time.time()), "hls": dict(sorted(m.items()))}))


def source_for(rel: str) -> str:
    local = LIB / rel
    if local.is_file():
        return str(local)
    return BASE + "/".join(urllib.parse.quote(s) for s in rel.split("/"))


def transcode(rel: str) -> Path:
    """rel = video path in manifest. Returns the output dir."""
    out_dir = HLS_OUT / Path(rel).with_suffix("")
    if (out_dir / "master.m3u8").is_file():
        return out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", source_for(rel),
        "-vf", "scale=-2:360", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28",
        "-c:a", "aac", "-b:a", "96k", "-ar", "44100",
        "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
        "-hls_segment_filename", str(out_dir / "seg-%03d.ts"),
        str(out_dir / "master.m3u8"),
    ]
    r = subprocess.run(cmd, capture_output=True, timeout=1800)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed for {rel}: {r.stderr.decode()[-400:]}")
    return out_dir


def upload(out_dir: Path, rel_dir: str, profile: str) -> None:
    aws = shutil.which("aws") or str(Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Amazon" / "AWSCLIV2" / "aws.exe")
    cmd = [aws, "s3", "sync", str(out_dir), f"s3://{LIB_BUCKET}/hls/{rel_dir}/",
           "--region", "us-east-1"]
    if profile:
        cmd += ["--profile", profile]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise RuntimeError(f"s3 sync failed for {rel_dir}: {r.stderr[-400:]}")


def main():
    ap = argparse.ArgumentParser(description="Transcode videos to HLS")
    ap.add_argument("--limit", type=int, default=5, help="max videos this run (default 5)")
    ap.add_argument("--all", action="store_true", help="convert every unconverted video")
    ap.add_argument("--upload", action="store_true", help="sync outputs to the library bucket hls/ prefix")
    ap.add_argument("--profile", default=os.environ.get("AWS_PROFILE", ""), help="AWS profile for --upload")
    ap.add_argument("--only", default="", help="substring filter on video path (e.g. Session_1.1.01)")
    args = ap.parse_args()
    if not shutil.which("ffmpeg"):
        print("error: ffmpeg not on PATH (install it, e.g. winget install Gyan.FFmpeg)", file=sys.stderr)
        return 2
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text())
    hls_map = load_hls_map()
    todo = [f["path"] for f in manifest["files"]
            if f["kind"] == "video" and f["path"] not in hls_map
            and (args.only in f["path"] if args.only else True)]
    if not args.all:
        todo = todo[: args.limit]
    print(f"make-hls: {len(todo)} video(s) to convert (map already has {len(hls_map)})")
    t0 = time.time()
    for rel in todo:
        out_dir = transcode(rel)
        rel_dir = Path(rel).with_suffix("").as_posix()
        if args.upload:
            upload(out_dir, rel_dir, args.profile)
        hls_map[rel] = rel_dir
        save_hls_map(hls_map)
        print(f"  ✓ {rel} → hls/{rel_dir}/ ({time.time() - t0:.0f}s elapsed)")
    print(f"make-hls: done in {time.time() - t0:.0f}s · map entries: {len(hls_map)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
