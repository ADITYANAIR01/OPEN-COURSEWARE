#!/usr/bin/env python3
"""Starter dataset pack: download 4 small canonical CSVs into
library/11-capstone-projects/datasets/ and (with --update-manifest) append
them to data/manifest.json exactly as scan.py would classify them.

Sources: mwaskom/seaborn-data (the cleaned datasets behind seaborn's
load_dataset — titanic/iris/tips/flights). Small (<1 MB total), stable URLs.
Usage: python scripts/fetch-datasets.py [--update-manifest]
"""
import argparse
import json
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "library" / "11-capstone-projects" / "datasets"
BASE = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/"
DATASETS = ["titanic.csv", "iris.csv", "tips.csv", "flights.csv"]

README = """# Starter dataset pack

Small canonical practice datasets (the seaborn-data cleaned copies):

- `titanic.csv` — passenger survival (classification, EDA, viz)
- `iris.csv` — Fisher's iris species (clustering/classification basics)
- `tips.csv` — restaurant tips (regression, grouping, viz)
- `flights.csv` — monthly airline passengers 1949–1960 (time series)

Sources: https://github.com/mwaskom/seaborn-data · fetched by
scripts/fetch-datasets.py. For bigger/offical-source data see the
Capstone topic links (UCI, data.gov, NYC Open Data, Kaggle).
"""


def main():
    ap = argparse.ArgumentParser(description="Download the starter dataset pack")
    ap.add_argument("--update-manifest", action="store_true",
                    help="append entries to data/manifest.json (scan.py-compatible)")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "README.md").write_text(README)
    got = []
    for name in DATASETS:
        dest = OUT / name
        if dest.is_file() and dest.stat().st_size > 0:
            print(f"  have {name} ({dest.stat().st_size} B) — skipping")
        else:
            with urllib.request.urlopen(BASE + name, timeout=60) as r:
                data = r.read()
            dest.write_bytes(data)
            print(f"  fetched {name} ({len(data)} B)")
        got.append(dest)
    print(f"datasets: {len(got)} files → {OUT}")

    if args.update_manifest:
        man_p = ROOT / "data" / "manifest.json"
        manifest = json.loads(man_p.read_text())
        have = {f["path"] for f in manifest["files"]}
        topic = "11-capstone-projects"
        for dest in [OUT / "README.md", *got]:
            rel = dest.relative_to(ROOT / "library").as_posix()
            if rel in have:
                continue
            st = dest.stat()
            entry = {
                "path": rel, "topic": topic, "provider": "datasets",
                "name": dest.name, "ext": dest.suffix.lstrip(".").lower(),
                "kind": "doc" if dest.suffix == ".md" else "data",
                "size": st.st_size, "mtime": int(st.st_mtime),
            }
            manifest["files"].append(entry)
            t = manifest["topics"].setdefault(topic, {"files": 0, "bytes": 0, "kinds": {}})
            t["files"] += 1
            t["bytes"] += st.st_size
            t["kinds"][entry["kind"]] = t["kinds"].get(entry["kind"], 0) + 1
            manifest["fileCount"] += 1
            manifest["totalBytes"] += st.st_size
            have.add(rel)
        manifest["generatedAt"] = int(time.time())
        manifest["files"].sort(key=lambda f: f["path"])
        tmp = man_p.with_suffix(".tmp.json")
        tmp.write_text(json.dumps(manifest))
        tmp.replace(man_p)
        print(f"manifest updated: {manifest['fileCount']} files · "
              f"{manifest['totalBytes'] / 1e9:.2f} GB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
