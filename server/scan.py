#!/usr/bin/env python3
"""Scan library/ and write data/manifest.json. Zero dependencies (stdlib only).

Usage:  python3 server/scan.py
Also imported by serve.py for on-demand rescans.
"""
import json
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
OUT = ROOT / "data" / "manifest.json"

KINDS = {
    ".mp4": "video", ".m4v": "video", ".mkv": "video", ".webm": "video", ".mov": "video",
    ".pdf": "pdf",
    ".zip": "archive", ".rar": "archive", ".7z": "archive", ".tar": "archive",
    ".gz": "archive", ".epub": "book", ".mobi": "book",
    ".ipynb": "notebook",
    ".csv": "data", ".tsv": "data", ".xlsx": "data", ".xls": "data", ".json": "data",
    ".py": "code", ".js": "code", ".sql": "code", ".r": "code", ".sh": "code",
    ".html": "doc", ".htm": "doc", ".md": "doc", ".txt": "doc",
    ".doc": "doc", ".docx": "doc", ".ppt": "doc", ".pptx": "doc",
    ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image",
    ".svg": "image", ".webp": "image",
    ".vtt": "subtitle", ".srt": "subtitle",
}
# Partial-download suffixes (Prism/temp writers) — never index these.
SKIP_EXT = {".part", ".tmp", ".crdownload", ".download"}


def kind_of(p: Path) -> str:
    return KINDS.get(p.suffix.lower(), "other")


def load_existing_manifest() -> dict | None:
    """The committed manifest shipped in data/manifest.json (may be None)."""
    try:
        return json.loads(OUT.read_text())
    except (OSError, ValueError):
        return None


def build_manifest(write: bool = True) -> dict:
    # library/ absent (fresh clone / this machine has no 7.6 GB media tree):
    # NEVER overwrite the committed manifest with an empty scan — serve.py
    # startup and /api/manifest both call this, and an empty rescan here
    # would silently destroy the shipped index. Explicit rescans are
    # rejected by serve.py in this state; returning the committed manifest
    # keeps every read path safe.
    if not LIB.is_dir():
        existing = load_existing_manifest()
        if existing and existing.get("fileCount"):
            return existing
        return {"generatedAt": int(time.time()), "fileCount": 0,
                "totalBytes": 0, "topics": {}, "files": []}
    files = []
    topics = {}
    if LIB.is_dir():
        for f in sorted(LIB.rglob("*")):
            if not f.is_file() or f.name.startswith("."):
                continue
            if f.suffix.lower() in SKIP_EXT:
                continue
            rel = f.relative_to(LIB).as_posix()
            parts = rel.split("/")
            topic = parts[0] if len(parts) > 1 else "_unsorted"
            provider = parts[1] if len(parts) > 2 else ""
            st = f.stat()
            entry = {
                "path": rel,            # relative to library/
                "topic": topic,         # top folder, e.g. 03-python
                "provider": provider,   # second folder, e.g. MIT-6.100L-...
                "name": f.name,
                "ext": f.suffix.lower().lstrip("."),
                "kind": kind_of(f),
                "size": st.st_size,
                "mtime": int(st.st_mtime),
            }
            files.append(entry)
            t = topics.setdefault(topic, {"files": 0, "bytes": 0, "kinds": {}})
            t["files"] += 1
            t["bytes"] += st.st_size
            t["kinds"][entry["kind"]] = t["kinds"].get(entry["kind"], 0) + 1

    # Preserve ffprobe durations from the previous manifest (scripts/
    # probe-durations.py) — rescans must not silently drop them.
    prev = load_existing_manifest()
    if prev:
        durs = {f["path"]: f["dur"] for f in prev.get("files", [])
                if isinstance(f.get("dur"), (int, float))}
        for f in files:
            if f["path"] in durs:
                f["dur"] = durs[f["path"]]

    manifest = {
        "generatedAt": int(time.time()),
        "fileCount": len(files),
        "totalBytes": sum(f["size"] for f in files),
        "topics": topics,
        "files": files,
    }
    if write:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(manifest))
        build_captions(files)
    return manifest


def build_captions(files: list) -> dict:
    """Regenerate data/captions.json: local video path -> [subtitle paths].

    OCW course sites (materials/site/pages/<unit>/<section>/<leaf>/data.json)
    embed, per lecture leaf, the download mp4 basename AND its caption files
    under static_resources/ (e.g. <md5>_<youtubeId>.vtt). Pairing within a
    leaf that names exactly one mp4 is exact — no guessing by stem/order.
    Leaves naming != 1 mp4 are skipped (ambiguous). .vtt sorts before .srt
    (browsers render WebVTT natively; the player converts SRT client-side).
    """
    import re
    by_name = {}
    for f in files:
        by_name.setdefault(f["name"], []).append(f["path"])
    captions = {}
    for f in files:
        if f["name"] != "data.json" or "/materials/site/pages/" not in f["path"]:
            continue
        provider_prefix = "/".join(f["path"].split("/")[:2]) + "/"
        try:
            content = json.loads((LIB / f["path"]).read_text())["content"]
        except (OSError, ValueError, KeyError, TypeError):
            continue
        mp4s = sorted(set(re.findall(r"([A-Za-z0-9_.\-]+\.mp4)", content)))
        subs = sorted(set(re.findall(r"static_resources/([A-Za-z0-9_.\-]+\.(?:vtt|srt))", content)))
        if len(mp4s) != 1 or not subs:
            continue
        vids = [p for p in by_name.get(mp4s[0], []) if p.startswith(provider_prefix)]
        if len(vids) != 1:
            continue
        paths = []
        for s in subs:
            hits = [p for p in by_name.get(s, []) if p.startswith(provider_prefix)]
            if len(hits) == 1:
                paths.append(hits[0])
        paths.sort(key=lambda p: (not p.endswith(".vtt"), p))
        if paths:
            captions[vids[0]] = paths
    out = ROOT / "data" / "captions.json"
    out.write_text(json.dumps({"generatedAt": int(time.time()), "captions": captions}))
    return captions


if __name__ == "__main__":
    if not LIB.is_dir():
        existing = load_existing_manifest()
        n = existing.get("fileCount", 0) if existing else 0
        print(f"scan: library/ not found — leaving committed manifest untouched ({n} files). "
              "Download/copy the media tree into library/ to rescan.")
        raise SystemExit(0)
    m = build_manifest()
    print(f"scan: {m['fileCount']} files · {m['totalBytes'] / 1e9:.2f} GB → data/manifest.json")
    for t, s in sorted(m["topics"].items()):
        kinds = ", ".join(f"{k}:{v}" for k, v in sorted(s["kinds"].items()))
        print(f"  {t}: {s['files']} files · {s['bytes'] / 1e6:.0f} MB · {kinds}")