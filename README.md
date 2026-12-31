# 🎓 OpenCourseware Hub

A centralized, **offline-first + online-blended** data-analytics learning library.
Everything legal-only: open licenses (CC), official free vendor training, official
Internet Archive / MIT OCW collections. **Video-first. No logins, no paywalls.**

> Built 2026-12-29 as a self-contained project: catalog + downloader plan + local
> hub server + web UI. No dependencies beyond Python 3 stdlib and a modern browser.

## Quickstart

```bash
# 1. start the hub (serves UI + APIs + library media with video seeking)
python3 server/serve.py                 # → http://127.0.0.1:8765

# 2. after downloads finish: unpack course ZIPs into browsable folders
scripts/extract.sh

# 3. any time files change: re-scan the library
scripts/refresh.sh

# 4. (optional) pre-warm real video thumbnails — the server also does this on demand
scripts/thumbs.sh
```

Open **http://127.0.0.1:8765** — that's the whole setup.

**Windows (PowerShell):** `python server\serve.py` runs the same hub; script twins
live at `scripts\refresh.ps1`, `scripts\extract.ps1`, `scripts\thumbs.ps1`. No
bash/WSL needed. The live cloud build is at
**https://opencourseware.adityanair.tech** (full 7.57 GB library; needs no local media).

## What's inside

| Path | Purpose |
|---|---|
| `catalog/catalog.json` | Master catalog: 12 topics → subtopics → resources (downloaded + online, licenses, embeds) |
| `library/` | **All downloaded content**, organized `library/<topic-folder>/<Provider-Name>/` |
| `data/manifest.json` | Generated index of everything in `library/` (kind, size, topic) |
| `server/serve.py` | Zero-dependency hub server (static UI + JSON API + Range-aware media + `/thumb` frames) |
| `server/scan.py` | Library scanner → manifest |
| `server/thumbs.py` | Video thumbnail extraction (macOS Quick Look first frames → `data/thumbs/`) |
| `web/` | The hub web app (design system + SPA views + player) |
| `scripts/` | `refresh.sh` (re-scan), `extract.sh` (unzip course packages), `thumbs.sh` (video thumbnails) |
| `docs/` | SOURCES (provider registry), ARCHITECTURE, **AWS-ARCHITECTURE** (2 patterns + `diagrams/`) + **AWS-RE-EVALUATION** (Pattern 2 chosen; corrected costs), CHANGELOG, BACKLOG, TODOS |

## Coverage strategy

No single open course covers a full commercial analytics syllabus. So:

- **Flagship:** MIT *The Analytics Edge* (15.071) — 193 videos + full materials —
  the closest single open course to a complete analytics bootcamp.
- **Topic-wise suite:** every syllabus topic (Excel, Python, SQL, Stats, Power BI,
  Tableau, Git, Web, AI tools, Projects, Career) has ≥1 resource whose `covers`
  list maps to its subtopics — visualized as a coverage matrix on each topic page.

## Quality policy (1080p question)

Official open *downloads* for these MIT courses are 300k/360p lecture-quality
(archive.org / OCW). 1080p+ exists only on providers' official YouTube channels —
downloading from YouTube violates their ToS, so the hub **embeds the official
playlists** for 1080p streaming (no login) alongside every downloaded course.
Each watch page has a "▶ Official 1080p stream" toggle.

## Progress & devices

Watch progress lives in **this browser profile only** (localStorage, `ocw.progress.v1`) —
nothing goes to the server, and every other device or browser profile keeps its **own
separate timeline** (nothing syncs, nothing is shared — by design). The footer badge
(🖥) names the current profile; click it to rename. Clearing browser data erases
progress: back up with **⬇ Export progress** and restore anywhere with **⬆ Import**
(merges a backup in).

## Principles

1. **Legal only** — CC licenses, official free training, official archive collections.
2. **Video-first** — downloadable/openly-streamable video preferred everywhere.
3. **No login / no paywall** — account-needed resources are honestly badged.
4. **Latest first** — 2024–2026 editions preferred (CS50x 2026, MS Learn 2026, Tableau 2027 course); classics kept when clearly best.
5. **Seamless mixing** — local files play in-app; online content embedded with honest badges.

See `docs/` for the provider registry, architecture, changelog, backlog — and the
**AWS deployment plan** (`docs/AWS-ARCHITECTURE.md` + diagrams in `docs/diagrams/` +
re-evaluation in `docs/AWS-RE-EVALUATION.md`):
**Pattern 1 "One Box"** ≈ **$12/mo flat** (Lightsail, 3 TB transfer included) ·
**Pattern 2 "Proper Cloud"** ≈ **$1/mo metered** (serverless S3 + CloudFront + Lambda —
egress is free under CloudFront's perpetual 1 TB always-free tier).
**Pattern 2 is chosen** (Dec 2026 re-evaluation): with AWS credits on hand it's effectively
free, and it carries the DevOps portfolio surface (CDK, OIDC CI/CD, serverless auth).