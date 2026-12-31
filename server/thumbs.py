#!/usr/bin/env python3
"""Video thumbnail extraction — no AI, no image input.

Extracts a PNG frame from each library video — ffmpeg at ~10s when available
(skips the t=0 copyright slate that makes many lecture thumbs identical),
else macOS Quick Look (`qlmanage`, built into the OS) — and caches it under
`data/thumbs/<relpath>.png`.
The hub server serves these via `GET /thumb/<path>`; the web UI falls back to
its procedural gradient whenever a frame is missing.

Usage:
    python3 server/thumbs.py             # generate thumbnails for all videos
    python3 server/thumbs.py --force     # regenerate every thumbnail
    python3 server/thumbs.py --jobs 6    # parallel qlmanage workers (default 4)
"""
import argparse
import os
import shutil
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
THUMBS = ROOT / "data" / "thumbs"

# Must stay in sync with scan.py KINDS video extensions.
VIDEO_EXT = {".mp4", ".m4v", ".mkv", ".webm", ".mov"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}


def cache_for(rel: str) -> Path:
    """Cache path for a library-relative path, e.g. '03-python/.../a.mp4' → data/thumbs/03-python/.../a.mp4.png"""
    return THUMBS / (rel + ".png")


def _generate_ffmpeg(src: Path, size: int, tmp: str):
    """Frame at ~10s via ffmpeg (cross-platform; skips t=0 title/copyright
    slates that make many MIT lectures byte-identical). Falls back to shorter
    seeks for very short clips. Returns the produced PNG path or None."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    produced = Path(tmp) / "frame.png"
    for seek in (10, 2, 0):
        try:
            r = subprocess.run(
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-ss", str(seek),
                 "-i", str(src), "-frames:v", "1", "-vf", f"scale='min({size},iw)':-2",
                 "-q:v", "3", str(produced)],
                capture_output=True, timeout=90,
            )
        except (OSError, subprocess.TimeoutExpired):
            return None
        if r.returncode == 0 and produced.is_file() and produced.stat().st_size > 0:
            return produced
    return None


def _generate_qlmanage(src: Path, size: int, tmp: str):
    """macOS Quick Look first frame (zero-dependency fallback when no ffmpeg)."""
    if not shutil.which("qlmanage"):
        return None
    try:
        r = subprocess.run(
            ["qlmanage", "-t", "-s", str(size), "-o", tmp, str(src)],
            capture_output=True, timeout=90,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    produced = Path(tmp) / (src.name + ".png")
    return produced if r.returncode == 0 and produced.is_file() else None


def generate(rel: str, src: Path, size: int = 480):
    """Extract one thumbnail frame. ffmpeg (seeked) preferred, qlmanage
    fallback. Returns the cache Path, or None on failure."""
    cache = cache_for(rel)
    try:
        cache.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="ocwthumb-") as tmp:
            produced = _generate_ffmpeg(src, size, tmp) or _generate_qlmanage(src, size, tmp)
            if produced is None:
                return None
            # Stage next to the cache, then rename — readers never see a partial file.
            stage = cache.with_name(cache.name + f".{os.getpid()}.{thread_id()}.tmp")
            shutil.move(str(produced), str(stage))
            os.replace(stage, cache)
        return cache
    except (OSError, subprocess.TimeoutExpired):
        return None


def thread_id() -> int:
    import threading
    return threading.get_ident()


def get(rel: str, src: Path, size: int = 480):
    """Cached thumbnail for a library video, generating it on first request."""
    cache = cache_for(rel)
    if cache.is_file() and cache.stat().st_size > 0:
        return cache
    return generate(rel, src, size)


def iter_videos():
    if not LIB.is_dir():
        return
    for f in sorted(LIB.rglob("*")):
        if not f.is_file() or f.name.startswith("."):
            continue
        if f.suffix.lower() in VIDEO_EXT:
            yield f.relative_to(LIB).as_posix(), f


def main():
    ap = argparse.ArgumentParser(description="Generate library video thumbnails (qlmanage first-frames)")
    ap.add_argument("--force", action="store_true", help="regenerate even if a cached thumbnail exists")
    ap.add_argument("--jobs", type=int, default=4, help="parallel qlmanage workers (default 4)")
    ap.add_argument("--size", type=int, default=480, help="thumbnail width px (default 480)")
    args = ap.parse_args()

    if not shutil.which("ffmpeg") and not shutil.which("qlmanage"):
        print("thumbs: no frame extractor found — install ffmpeg (preferred; seeks past "
              "the t=0 slate) or run on macOS (qlmanage). The UI keeps its gradient fallback.")
        return
    todo = [(rel, src) for rel, src in iter_videos()
            if args.force or not cache_for(rel).is_file()]
    if not todo:
        print("thumbs: everything already cached — nothing to do (use --force to regenerate)")
        return
    print(f"thumbs: generating {len(todo)} thumbnail(s) with {args.jobs} worker(s)…")
    t0 = time.time()
    done = ok = 0
    with ThreadPoolExecutor(max_workers=max(1, args.jobs)) as ex:
        for rel, src in todo:
            if generate(rel, src, args.size):
                ok += 1
            done += 1
            if done % 25 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)} ({ok} ok) — {time.time() - t0:.0f}s elapsed")
    print(f"thumbs: {ok}/{len(todo)} generated → data/thumbs/  ({time.time() - t0:.0f}s)")
    if ok < len(todo):
        print("thumbs: note — formats Quick Look can't decode (e.g. some .mkv/.webm) keep the UI gradient fallback")


if __name__ == "__main__":
    main()