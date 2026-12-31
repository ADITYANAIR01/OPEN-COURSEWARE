#!/usr/bin/env python3
"""Restore library/ from the cloud origin (CloudFront /media/*).

Downloads every file in data/manifest.json to its library/ path, verifying
sizes (resumable: correct-size files are skipped). Egress rides the
distribution's free tier. Usage: python scripts/pull-library.py [--workers 8]
"""
import argparse
import json
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
BASE = "https://opencourseware.adityanair.tech/media/"


def fetch(entry):
    dest = LIB / entry["path"]
    if dest.is_file() and dest.stat().st_size == entry["size"]:
        return entry["path"], True, "have"
    url = BASE + "/".join(urllib.parse.quote(s) for s in entry["path"].split("/"))
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as fh:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                fh.write(chunk)
        if tmp.stat().st_size != entry["size"]:
            tmp.unlink(missing_ok=True)
            return entry["path"], False, f"size mismatch {tmp.stat().st_size if tmp.exists() else 0} != {entry['size']}"
        tmp.replace(dest)
        return entry["path"], True, "fetched"
    except Exception as e:
        return entry["path"], False, str(e)[:160]


def main():
    ap = argparse.ArgumentParser(description="Restore library/ from the cloud origin")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text())
    files = manifest["files"]
    print(f"pull-library: {len(files)} files ({manifest['totalBytes'] / 1e9:.2f} GB) from CDN, {args.workers} workers")
    t0 = time.time()
    ok = fetched = 0
    failures = []
    done_bytes = 0
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        for i, (path, good, how) in enumerate(ex.map(fetch, files), 1):
            if good:
                ok += 1
                fetched += 1 if how == "fetched" else 0
            else:
                failures.append((path, how))
            if i % 250 == 0 or i == len(files):
                print(f"  {i}/{len(files)} ({ok} ok, {fetched} fetched) — {time.time() - t0:.0f}s")
    print(f"pull-library: {ok}/{len(files)} ok ({fetched} fetched) in {time.time() - t0:.0f}s")
    for p, why in failures[:20]:
        print(f"  FAIL {p}: {why}")
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
