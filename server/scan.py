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
}
# Partial-download suffixes (Prism/temp writers) — never index these.
SKIP_EXT = {".part", ".tmp", ".crdownload", ".download"}


def kind_of(p: Path) -> str:
    return KINDS.get(p.suffix.lower(), "other")


def build_manifest(write: bool = True) -> dict:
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
    return manifest


if __name__ == "__main__":
    m = build_manifest()
    print(f"scan: {m['fileCount']} files · {m['totalBytes'] / 1e9:.2f} GB → data/manifest.json")
    for t, s in sorted(m["topics"].items()):
        kinds = ", ".join(f"{k}:{v}" for k, v in sorted(s["kinds"].items()))
        print(f"  {t}: {s['files']} files · {s['bytes'] / 1e6:.0f} MB · {kinds}")