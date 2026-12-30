# Architecture

## Goals & constraints

- **Zero dependencies**: Python 3 stdlib server, vanilla ES-module frontend. Nothing to install, nothing to build.
- **Offline-first**: everything downloadable is downloaded into `library/`; online content is embedded/linked only where no legal download exists.
- **Seamless mixing**: one UI, one search, one progress system across local files and online streams.
- **Self-improving**: catalog is data (JSON), content is additive (drop files in `library/`), iterations are logged.

## Folder hierarchy (and why)

```
OPENCOURSEWARE/
├── catalog/catalog.json     # single source of truth for topics/resources (data, not code)
├── library/                 # ALL downloads — topic-numbered folders, provider subfolders
│   └── <NN-topic>/<Provider-Name>/{videos,materials,...}
├── data/manifest.json       # generated index of library/ (never hand-edited)
├── server/                  # serve.py (HTTP+API), scan.py (manifest builder)
├── web/                     # static SPA: index.html + assets/{css,js}
├── scripts/                 # refresh.sh, extract.sh (ops helpers)
└── docs/                    # SOURCES, ARCHITECTURE, CHANGELOG, BACKLOG, TODOS
```

Numbered topic folders (`01-…`–`12-`) keep `library/` ordering stable and map 1:1
to catalog `topic.folder`, so the scanner can attribute files to topics without
reading the catalog.

## Data flow

```
catalog.json ─────────────┐
                          ├──▶ serve.py ──▶ /api/catalog   ┐
library/ ──▶ scan.py ──▶ manifest.json ──▶ /api/manifest   ├──▶ web app (state.js merges)
                          │        /api/rescan (POST)      │        │
                          └──▶ /media/<path> (Range)  ◀────┘   views + player + progress (localStorage)
```

- `scan.py` walks `library/`, classifies files by extension into kinds
  (video/pdf/book/notebook/archive/data/code/doc/image), and writes
  `data/manifest.json` (also computes per-topic counts/bytes).
- `serve.py` caches the manifest for 10s; `POST /api/rescan` forces a rebuild.
- The frontend (`state.js`) merges catalog + manifest + localStorage progress:
  a downloaded resource is resolved to its files by `localPath` prefix.

## Catalog schema (`catalog/catalog.json`)

```jsonc
{
  "version": "2026.12.29-1", "updated": "...", "reviewedAt": "...",
  "philosophy": "...", "coverageStrategy": "...", "qualityNote": "...",
  "topics": [{
    "id": "python", "order": 3, "name": "...", "icon": "🐍",
    "folder": "03-python",              // maps to library/ folder
    "cwhSection": "...",                 // commercial-syllabus mapping
    "blurb": "...",
    "subtopics": ["..."],                // coverage matrix rows
    "resources": [{
      "id": "mit-6-100l", "title": "...", "provider": "...", "providerUrl": "...",
      "license": "CC BY-NC-SA 4.0", "year": 2022,
      "access": "downloaded|online|tool",
      "media": "video|book|notebook|interactive|docs|tool",
      "priority": 1,                     // 1 = headline resource for the topic
      "localPath": "03-python/MIT-6.100L-...",  // downloaded only; relative to library/ (matches manifest paths)
      "embed": {"kind":"playlist|video","id":"...","provider":"...","quality":"1080p"},
      "covers": ["subtopic", "..."],     // drives the coverage matrix
      "noLogin": true, "community": false,
      "notes": "..."
    }]
  }]
}
```

## Manifest schema (`data/manifest.json`)

```jsonc
{ "generatedAt": 0, "fileCount": 0, "totalBytes": 0,
  "topics": { "03-python": {"files":0,"bytes":0,"kinds":{"video":26}} },
  "files": [{ "path":"03-python/…/lec01.mp4", "topic":"03-python",
              "provider":"MIT-6.100L-…", "name":"…", "ext":"mp4",
              "kind":"video", "size":0, "mtime":0 }] }
```

## Server routes (`server/serve.py`, default port 8765)

| Route | Purpose |
|---|---|
| `GET /` | web app shell |
| `GET /api/health` | liveness |
| `GET /api/catalog` | catalog JSON |
| `GET /api/manifest[?fresh=1]` | library index (10s cache) |
| `POST /api/rescan` | force rebuild + return counts |
| `GET|HEAD /media/<path>` | library file with **HTTP Range** (video seeking), MIME by type, traversal-guarded |
| `GET /thumb/<path>` | real video thumbnail — Quick-Look first frame cached in `data/thumbs/` (`server/thumbs.py`, no AI/image input); ETag + 1h cache; 404 → UI gradient fallback |

## Frontend routes (hash router, `web/assets/js/app.js`)

| Hash | View |
|---|---|
| `#/` | Home: hero, stats, continue-watching, topic grid |
| `#/topic/<id>` | Topic: coverage matrix, downloaded + online resources |
| `#/browse/<libraryPath>` | Folder browser (grouped by kind) |
| `#/watch/<filePath>` | Player: playlist, resume, auto-advance, shortcuts, 1080p toggle |
| `#/doc/<filePath>` | Viewer: PDF/HTML iframe, text/code/ipynb render, archive download card |
| `#/online/<resourceId>` | Official YouTube embed (playlist/video) or external link card |
| `#/search?q=` | Search across resources + files |

## Frontend modules

- `api.js` — fetch layer + media/embed URL builders
- `state.js` — catalog/manifest/progress store + derivations (stats, search, continue-watching)
- `ui.js` — shared primitives (toast, ring, badges, name formatting, empty states)
- `views.js` — pure-ish renderers returning `{html, title, crumbs, mount?}`
- `player.js` — watch view lifecycle (resume/save/auto-advance/shortcuts/stream toggle)
- `app.js` — router + sidebar + topbar wiring

## Design system

- `tokens.css` — dark-first color scale, type scale, 4px spacing, radii, shadows, motion. Light theme via `[data-theme="light"]`.
- `base.css` — reset, app shell grid (sidebar 288px + content), scrollbars, focus states, responsive (sidebar → drawer < 900px).
- `components.css` — cards, badges (OFFLINE/ONLINE/TOOL/COMMUNITY/1080p), chips, rings, player + playlist, doc viewer, embeds, toasts, empty states, coverage matrix.

## Progress model (localStorage `ocw.progress.v1`)

```jsonc
{ "files":     { "<library path>": {"t": 123.4, "dur": 3600, "done": false, "ts": 0} },
  "resources": { "<resource id>":  {"done": true, "ts": 0} } }
```

Topic progress = completed videos / total videos. Auto-complete at ≥92% watched.
Manual ✔ on any file/doc/online resource. No accounts, no server state.

**Per-browser-profile isolation:** the store lives in one browser profile's localStorage —
devices and profiles never share or sync progress (each keeps its own timeline by design).
A device label (`ocw.device.name`, auto-detected OS · browser, click-to-rename in the
footer badge) tells you which profile you're in. Clearing browser data erases progress;
⬇ Export / ⬆ Import (JSON, merges) is the backup and move mechanism. Notes share the same
isolation model (`ocw.notes.v1`).

## How to extend

**Add a downloaded resource**
1. Queue the download into `library/<topic-folder>/<Provider-Name>/` (Prism or manual).
2. Add a resource object to the topic in `catalog.json` (`access:"downloaded"`, `localPath`, `covers`, license, year).
3. `scripts/refresh.sh` (or ⟳ Re-scan in the UI). If it's a course ZIP: `scripts/extract.sh`.

**Add an online resource** — add the object with `access:"online"`, `providerUrl`,
`embed` (official YouTube playlist/video id) when one exists, `noLogin`, `covers`.

**Add a topic** — create `library/NN-name/`, add a topic object (order, folder,
subtopics, resources). The UI picks it up automatically.

## Self-improvement loop

`docs/TODOS.md` (plan status) → work → `docs/CHANGELOG.md` (versioned entries) →
`docs/BACKLOG.md` (parked ideas) → repeat. Catalog bumps its `version`/`reviewedAt`
whenever resources are re-verified (quarterly cadence suggested).