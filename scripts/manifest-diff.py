#!/usr/bin/env python3
"""Manifest diff: catalog 'downloaded' expectations vs the library index.

For every catalog resource with access="downloaded" + localPath, count the
manifest files under that prefix. Zero files = missing download (expected
counts aren't catalogued, so presence is the signal). Exit 1 when anything
is missing (CI-friendly); --json for machine-readable output.

Usage: python scripts/manifest-diff.py [--json]
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser(description="Catalog vs manifest download diff")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    catalog = json.loads((ROOT / "catalog" / "catalog.json").read_text())
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text())
    files = [f["path"] for f in manifest.get("files", [])]

    rows = []
    for t in catalog["topics"]:
        for r in t.get("resources", []):
            if r.get("access") != "downloaded" or not r.get("localPath"):
                continue
            prefix = r["localPath"].rstrip("/") + "/"
            present = sum(1 for p in files if p.startswith(prefix) or p == r["localPath"])
            rows.append({
                "topic": t["name"],
                "resource": r["title"],
                "localPath": r["localPath"],
                "files": present,
                "status": "ok" if present else "MISSING",
            })
    missing = [r for r in rows if r["status"] == "MISSING"]

    if args.json:
        print(json.dumps({"checked": len(rows), "missing": missing, "rows": rows}, indent=2))
    else:
        print(f"manifest-diff: {len(rows)} downloaded resources checked · "
              f"{len(rows) - len(missing)} present · {len(missing)} missing")
        for r in missing:
            print(f"  MISSING  [{r['topic']}] {r['resource']}  ({r['localPath']})")
        if not missing:
            print("  all downloaded resources present in the manifest ✓")
    return 1 if missing else 0


if __name__ == "__main__":
    raise SystemExit(main())
