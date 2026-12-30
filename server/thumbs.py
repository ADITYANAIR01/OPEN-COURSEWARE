#!/usr/bin/env python3
"""Video thumbnail extraction — zero dependencies, no AI, no image input.

Extracts a first-frame PNG from each library video using macOS Quick Look
(`qlmanage`, built into the OS) and caches it under `data/thumbs/<relpath>.png`.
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


def generate(rel: str, src: Path, size: int = 480):
    """Extract one frame with qlmanage. Returns the cache Path, or None on failure."""
    cache = cache_for(rel)
    try:
        cache.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="ocwthumb-") as tmp:
            r = subprocess.run(
                ["qlmanage", "-t", "-s", str(size), "-o", tmp, str(src)],
                capture_output=True, timeout=90,
            )
            produced = Path(tmp) / (src.name + ".png")
            if r.returncode != 0 or not produced.is_file():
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