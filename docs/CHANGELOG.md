# Changelog

All notable changes to this project. Semantic-ish versioning: `YYYY.MM.DD-n`.

## Improvement loop — 2026-12-29 (post-build iterations)

Ongoing self-improvement passes (ideas parked in `docs/BACKLOG.md`). Web-asset changes;
the catalog stays at v2026.12.29-2 unless resource data changes.

### Iteration 1 — Accessibility & polish
- **Contrast (WCAG AA):** dark `--text-faint` #67738c→#8494ad, light `--text-faint`
  #7c8aa5→#5b6b87, light `--offline` #0e9f6e→#067647. Verified by computation:
  3.6→5.6, 3.5→5.4, 3.4→5.7 (:1); OFFLINE badge ≈4.9:1 on its tint. `tokens.css`.
- **Search focus:** the sidebar search no longer keeps focus after navigation (it was
  silently disabling player keyboard shortcuts on Watch). `app.js paint()`.
- **Iframe sandbox:** mirrored-HTML doc iframes get `sandbox="allow-scripts allow-modals"`
  so OCW pages can't reach the parent frame; the "↗ New tab" button remains the escape
  hatch. `views.js renderDoc`.
- **Captions investigated (parked):** 624 of 625 subtitle files are YouTube-ID/hashed
  names orphaned from the local video filenames (e.g. `…_ww-S4khiumM.vtt` vs
  `MIT15_071S17_Session_1.1.01_300k.mp4`), so auto-wiring `<track>` isn't feasible
  without a brittle hash-map. Left in BACKLOG.

### Iteration 2 — Version control
- `git init` (branch `main`) + `.gitignore` excluding `library/` (7 GB) and the
  generated `data/manifest.json` — both regenerable. First commit captures the full
  source (catalog, server, web, scripts, docs — 22 files).
- Repo-local placeholder identity `adityanair <adityanair@local>`; change it with
  `git config user.email you@example.com && git commit --amend --reset-author --no-edit`.

### Iteration 3 — Progress backup (export / import)
- Watch progress lived only in `localStorage` (silently lost on browser-clear or
  machine-switch). Added sidebar **⬇ Export** (downloads `ocw-progress-YYYY-MM-DD.json`)
  and **⬆ Import** (merges a backup back, behind a confirm). `index.html` + `app.js`.
- Verified end-to-end in-browser: export emits correct pretty-printed JSON of the whole
  progress store; guard toast + import path wired and syntax-clean.

### Iteration 4 — Visual QA of iterations 1-3 (Muse Ember subagent)
- Focused image-capable pass on the new contrast tokens, the Export/Import buttons and the
  export flow. **Pass**: contrast readable in both themes, export emitted a correct toast,
  no regressions across Home/Topic/Browse/Search/Watch, clean console. One minor finding
  (sidebar footer below the fold at short window heights) → fixed in iteration 5.

### Iteration 5 — Pin the sidebar footer
- `.topic-nav` is now `min-height:0; overflow-y:auto`, making the topic list the scroll
  region so `.sidebar-foot` (Re-scan/Theme/Export/Import + stats) stays pinned at the
  bottom. Verified at a simulated 620px sidebar: footer bottom == sidebar bottom, the nav
  scrolls, and the sidebar itself no longer does. `components.css`.

### Iteration 6 — "🎲 Surprise me"
- Home-hero button jumps to a random **unwatched** lecture from anywhere in the library
  (falls back to any video once everything's done). Event-delegated so it survives the
  view re-rendering. Verified live: click → watch page with a random session loading.
  `views.js` + `app.js`.

### Iteration 7 — Video quality: 1080p everywhere + surfaced
- **Concern:** downloaded courses looked "very low quality" (360p) and the catalog felt dated.
- **Reality check:** offline downloads cap at 300k/360p (a legal limit — 1080p lives only on
  YouTube, which can't be downloaded). The catalog is in fact **85% current** (46 of 54
  resources are 2024–2027); the only old items are deliberate MIT classics (15.071 '17, 6.0002 '16).
- **Filled the two missing 1080p streams:** MIT 6.0002 (official OCW playlist
  `PLUl4u3cNGP619EG1wp0kT-7rDE_Az5TNd`) and ae-unit7 (15.071 playlist). **All 4 downloaded
  video courses now have an official 1080p stream.**
- **Surfaced 1080p** so nobody is stuck on 360p: downloaded-course cards get a "▶ 1080p
  stream" button; the watch page gets a prominent "▶ Watch in 1080p" button plus an honest
  note ("Offline copy is 360p — use Watch in 1080p for HD"). `catalog.json` (v2026.12.29-3),
  `views.js`, `player.js`. Verified: cards, watch note/button, and the new 6.0002 embed render.

### Iteration 8 — Catalog expansion: newer free video resources
- Responding to "catalog feels dated / low-quality": researched and added **4 reputable, free,
  no-login YouTube educator channels** (badged COMMUNITY like StatQuest), each with an official
  1080p playlist embed:
  - **Andrej Karpathy — Neural Networks: Zero to Hero** (ai-tools) — build deep learning from scratch.
  - **3Blue1Brown — Essence of Linear Algebra** (foundations) — evergreen visual math for ML/data.
  - **Alex The Analyst — Data Analyst Portfolio Projects** (career) — practical analyst career/portfolio.
  - **codebasics — Data Analysis Projects, end-to-end** (projects) — hands-on Power BI/Excel/SQL.
- Catalog **v2026.12.29-4** (54 → 58 resources); coverage still **0 gaps**. Verified: cards render
  with COMMUNITY badges + Stream 1080p, and all 4 embeds load. Playlist IDs from creator-page/channel
  search attribution — a visual spot-check is worthwhile (see SOURCES.md).

### Iteration 9 — Embed verification + 3 more free video channels
- **Verified** the iteration-8 embeds via a Muse Ember subagent (opened each playlist on
  YouTube): Karpathy, 3Blue1Brown, Alex The Analyst and codebasics are all the **official
  creators'** uploads — no mirrors. Nothing to replace.
- Added 3 more reputable free YouTube educator channels (COMMUNITY-badged, official 1080p
  embeds, channel-prefix-matched playlists):
  - **Corey Schafer — Python Programming Beginner Tutorials** (python) — gold-standard free
    Python series (evergreen fundamentals).
  - **Luke Barousse — Power BI for Data Analytics** (bi-tools, 2025) — recent practitioner
    Power BI full course (1.8M+ views).
  - **Krish Naik — Complete Machine Learning** (ai-tools) — applied-ML roadmap (scikit-learn,
    classical algorithms, end-to-end projects).
- Catalog **v2026.12.29-5** (58 → 61 resources); coverage still **0 gaps**; all 3 embeds load.

## v2026.12.29-2 — 2026-12-29 · Post-download integration + UI fixes

### Downloads & extraction (Phase 2 complete)
- All Prism downloads finished; ran `scripts/extract.sh` → unpacked 4 MIT course-material
  ZIPs (15.071, 6.0002, 6.100L, 18.05) into browsable `materials/site/` folders.
- Extracted the Python Data Science Handbook archive → **136 Jupyter notebooks** now
  browsable (`library/03-python/Python-Data-Science-Handbook/site/notebooks/`).
- Library grew 244 → **6635 files (~7.6 GB)**; manifest rebuilt.

### Critical fix — downloaded courses appeared empty
- Root cause: catalog `localPath` values carried a `library/` prefix while manifest paths
  are library-relative, so every resource→file match failed (0 files, no Watch/Open
  buttons, empty Browse, "0 B" topic stats, no 1080p toggle).
- Fix: stripped the prefix from all 12 `localPath` values **and** added defensive
  normalization in `state.js initState()` so catalog/manifest drift can't silently recur.
- Verified: all 12 downloaded resources resolve (e.g. 15.071 → 3871 files, 6.100L → 832).

### Coverage (Phase 5) — every subtopic now has ≥1 resource
- visualization: added **Matplotlib — official documentation & tutorials** (covers
  "Plotting (Python)"); blurb updated. URL verified (matplotlib.org/stable/, v3.11.2).
- web: tagged the freeCodeCamp curriculum hub with "Chart libraries" (its D3 data-viz cert).
- Coverage re-check: **0 uncovered subtopics** across all 12 topics.

### UI fixes (from browser QA)
- Continue-watching showed "20816d ago" → now passes the watch timestamp to `relTime()` (`views.js`).
- Browse rows of extracted mirrors were indistinguishable ("index"/"data" ×hundreds) →
  rows now show a faint parent-folder path (`views.js renderBrowse`).
- `dispName()` left version artifacts ("lecture 2 1") → strips the `version-N(_M)` segment (`ui.js`).
- Search file-row paths overflowed the viewport → `.srow .grow` column-flex + ellipsis (`components.css`).
- FLAGSHIP pill overlapped the OFFLINE badge → reserved header space on flagship cards (`components.css`).

### Verification
- Full visual QA driven by a **Muse Ember 1.1 subagent** (image-capable; the orchestrating
  model can't accept image input): screenshot-verified every view, click-through navigation,
  real playback/seek, theme/rescan, 390px mobile drawer. Surfaced the critical prefix bug +
  10 further issues (fixed above or parked in BACKLOG). No app-code console errors remain.

## v2026.12.29-1 — 2026-12-29 · Initial build

### Research
- Deep research pass across FMHY-listed reputable providers + official sources:
  MIT OCW, Harvard CS50, Microsoft Learn, Tableau, freeCodeCamp, OpenStax,
  PY4E, Python Data Science Handbook, Pro Git, StatQuest, open-data portals.
- Verified licenses, no-login status, recency (2026 editions: CS50x 2026,
  MS Learn 2026 modules, Excel 2026 tutorial; community Tableau *2027* course).
- Coverage strategy settled: flagship (MIT 15.071, 193 videos) + topic-wise suite
  where every subtopic of a commercial syllabus maps to ≥1 resource.

### Catalog
- `catalog/catalog.json` v2026.12.29-1: 12 topics, ~40 resources, subtopic
  coverage lists, embeds (official YouTube playlists), licenses, years, notes.

### Downloads (queued via Prism → `library/`)
- MIT 15.071: course ZIP + 193 session videos (~2 GB, 300k official archive copies)
- MIT 6.0002: 15 lecture videos + course ZIP
- MIT 6.100L: course ZIP + 26 official OCW lecture MP4s (360p, ~2.4 GB)
- MIT 18.05 S2022: full materials ZIP
- OpenStax: Introductory Statistics 2e + Introductory Business Statistics 2e (PDFs)
- PY4E book PDF (CC BY 4.0) · Python Data Science Handbook (GitHub master ZIP)
- Pro Git 2e: PDF + EPUB (official CC book)
- Quality policy documented: offline = lecture-quality; 1080p via embedded official streams.

### Code
- `server/scan.py` — library scanner → `data/manifest.json` (kind classification, per-topic stats).
- `server/serve.py` — zero-dependency hub server: static UI, `/api/{health,catalog,manifest,rescan}`,
  Range-aware `/media/*` (video seeking), path-traversal guard, 10s manifest cache.
- `web/` — design system (tokens/base/components CSS, dark-first + light theme),
  SPA (hash router): Home, Topic (coverage matrix), Browse, Watch (playlist, resume,
  auto-advance, shortcuts, 1080p stream toggle), Doc (pdf/html/text/ipynb viewer),
  Online (official embeds), Search. Progress in localStorage; continue-watching;
  toasts; rescan button; responsive sidebar.
- `scripts/refresh.sh`, `scripts/extract.sh`.

### Docs
- README (quickstart + principles), ARCHITECTURE (hierarchy, data flow, schemas,
  routes, extension guide), SOURCES (provider registry + watchlist), TODOS, BACKLOG.