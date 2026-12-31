# OpenCourseware Hub — Master TODO Breakdown

> Vision: A centralized, offline-first + online-blended data analytics learning hub.
> Video-first. No logins, no paywalls. Latest (2026/2027) content. Clean architecture.
> Self-improving via CHANGELOG + BACKLOG iterations.

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done

---

## Phase 1 — Research & Catalog (deep)

### 1.1 Topic research (latest 2026/2027 offerings)
- [x] Foundations: flagship identified — MIT 15.071 The Analytics Edge (closest single open course to a full bootcamp) + MIT 6.0002 computational thinking
- [x] Excel / Spreadsheets: Microsoft Learn official free training (M365/Excel paths, 2026 tutorial) — web-only (proprietary software; no legal downloadable course)
- [x] Python basics: MIT 6.100L F2022 — 26 official downloadable lectures + ZIP + official 1080p playlist
- [x] Python advanced: Python Data Science Handbook (official GitHub notebooks: NumPy/Pandas/Matplotlib/Seaborn/sklearn) + freeCodeCamp DAP cert
- [x] SQL: CS50 SQL (Harvard) — site + official playlist + CS50x 2026 Week 7; no legal bulk download → embedded streaming
- [x] Probability & Statistics: MIT 18.05 S2022 materials ZIP + OpenStax Stats 2e & Business Stats 2e (CC PDFs) + MIT RES.6-012 & StatQuest playlists
- [x] Data visualization: 15.071 Unit 7 (local) + Chart.js/D3 official docs
- [x] Power BI: Microsoft Learn hub/starter/PL-300 (2026) + Power BI Desktop free tool + community 2026 full course (badged)
- [x] Tableau: official free training hub + community 2027 full course (badged, newest found)
- [x] Git & GitHub: Pro Git 2e official book (CC) downloaded PDF+EPUB + Learn Git Branching + GitHub Skills (account badged)
- [x] Web dev for analysts: freeCodeCamp RWD + curriculum hub, MDN, The Odin Project, Chart.js
- [x] AI tools: MS Learn AI/Copilot browse, MIT 13-AI-courses map, Copilot docs, Ollama, StatQuest ML playlist
- [x] Capstone projects & datasets: course assignments (local ZIPs), CS50 SQL final project, FCC projects, data.gov/UCI/NYC/Google Dataset Search (+Kaggle account-badged)
- [x] Career: PL-300 path (free training, paid exam noted), FCC free certs, Kaggle Learn (account badged)

### 1.2 Per-resource verification
- [x] License checked for every resource (CC / official-free / official-archive)
- [x] No-login checked; account-needed items badged honestly (Kaggle, GitHub Skills)
- [x] No paywall for learning content; paid parts noted (PL-300 exam, edX certs)
- [x] Year/version recorded; 2024–2026 preferred (CS50x 2026, MS Learn 2026, Tableau 2027)
- [x] Video availability + download URLs verified (OCW ZIPs, archive.org collections, OCW direct MP4s, official PDFs)
- [x] Source page URLs recorded in catalog + docs/SOURCES.md

### 1.3 Catalog build
- [x] Flagship + topic-wise strategy decided & documented (coverageStrategy in catalog)
- [x] `catalog/catalog.json` v2026.12.29-1 written (12 topics, ~40 resources)
- [x] Subtopic coverage matrix: every topic page shows subtopics × covering resources

---

## Phase 2 — Downloads (Prism → `library/`, video-first)

- [x] MIT 15.071: ZIP + 193 videos queued (~2 GB)
- [x] MIT 6.0002: 15 videos + ZIP queued
- [x] MIT 6.100L: ZIP + 26 official lecture MP4s queued (~2.4 GB)
- [x] MIT 18.05 S2022: materials ZIP queued
- [x] OpenStax Statistics 2e + Business Statistics 2e PDFs queued
- [x] Python Data Science Handbook (GitHub master ZIP) queued
- [x] PY4E book PDF queued
- [x] Pro Git 2e PDF + EPUB queued
- [x] CS50 SQL / MS Learn / Tableau / freeCodeCamp: verified no legal bulk download → online embeds/links (documented in SOURCES.md)
- [x] Verify downloads finished + re-scan + `extract.sh` (4 MIT material ZIPs + PDSH notebooks extracted; library 244 → 6635 files)
- [x] Quality decision documented (offline 300k/360p vs embedded official 1080p streams)

---

## Phase 3 — Web App (local hub, zero dependencies)

### 3.1 Backend
- [x] `server/scan.py` → `data/manifest.json` (topic/provider/kind/size/mtime)
- [x] `server/serve.py`: static web/, /api/{health,catalog,manifest,rescan}, /media/* with Range + MIME + traversal guard

### 3.2 Design system
- [x] `tokens.css` (dark-first + light theme, type/spacing/radii/shadow/motion scales)
- [x] `base.css` (reset, shell grid, scrollbars, focus, responsive drawer)
- [x] `components.css` (cards, badges, chips, rings, player, playlist, doc viewer, embeds, toasts, empty states, coverage matrix)

### 3.3 Frontend
- [x] `index.html` shell (sidebar + topbar + view + toasts)
- [x] `api.js`, `state.js` (catalog+manifest+progress merge, stats, search, continue-watching)
- [x] `ui.js` (toast, ring, badges, dispName, empty states)
- [x] `views.js` (Home, Topic+coverage matrix, Browse, Watch, Doc, Online, Search, 404)
- [x] `player.js` (playlist, resume, auto-advance, ≥92% auto-complete, shortcuts, 1080p stream toggle)
- [x] `app.js` (hash router, sidebar rings, rescan, theme toggle, "/" search focus, mobile menu)
- [x] Progress: localStorage, topic rings, continue-watching cards

### 3.4 Run & verify
- [x] Start server + curl-test APIs (health/catalog/manifest/rescan/media Range all pass)
- [x] Open hub in OpenCode browser panel + screenshot verify (Muse Ember subagent)
- [x] Test: video seek/resume, PDF render, embeds, search, progress persistence
- [x] Fix issues found (iteration 1 — critical prefix bug + 7 UI fixes; polish parked in BACKLOG)

---

## Phase 4 — Docs & self-improvement loop

- [x] `README.md` (quickstart, structure, principles, quality policy)
- [x] `ARCHITECTURE.md` (hierarchy rationale, data flow, schemas, routes, extension guide)
- [x] `docs/SOURCES.md` (provider registry, licenses, download channels, watchlist)
- [x] `docs/CHANGELOG.md` (v2026.12.29-1 entry)
- [x] `docs/BACKLOG.md` (content/UX/ops improvement ideas)
- [x] `scripts/refresh.sh`, `scripts/extract.sh`
- [x] This file kept current

## Phase 5 — Final verification

- [x] All Prism downloads finished; manifest reflects library; extraction run (6635 files)
- [x] Full click-through of every topic in the hub (QA subagent — all views + interactions)
- [x] Coverage check: every syllabus topic/subtopic has ≥1 resource (0 gaps)
- [x] Final report to user (what's local, what's online, how to use) — delivered 2026-12-30, together with the AWS deployment plan (`docs/AWS-ARCHITECTURE.md` + `docs/diagrams/`)

## Phase 6 — Iteration 17: local/Windows hardening + captions + AWS Phase ③ backend

- [x] Fix: server start/rescan no longer clobbers the committed manifest when `library/` is absent (409 + warning); verified MD5-stable on Windows
- [x] Windows script twins (`scripts/*.ps1`); ffmpeg thumbnail backend (seeked frames) with qlmanage fallback
- [x] Captions wired to the player: `data/captions.json` exact pairing from OCW leaf pages (193/234 videos), stem fallback, client-side SRT→VTT; dual-mode synced artifact
- [x] Prod-QA quick wins: progress-pill wording, hashed-PDF display names, chip-bar overflow fades, search clear, `--faint` contrast (5.59:1), live-URL fallbacks
- [x] AWS Phase ③: pure TS merge (`cdk/lib/progress-merge.ts`, 10 unit tests) + Lambda handler (`srvTs` stamping, ≤10 KB delta cap) + `OcwcProgressStack` (Cognito/DynamoDB PITR/API GW JWT, synth-verified) + browser sync client (`sync.js`, parity-tested mirror) + CI sync-config generation
- [x] Sign-in UI + token refresh for sync (iter 18: `auth.js` modal + refresh-on-401; authenticated smoke passed, payload-2.0 bug caught+fixed)
- [~] AWS Phase ④ remainder: $25 budget + Lambda/API alarms + SNS topic deployed (iter 18); remaining manual: subscribe an email to the Alerts topic, optional S3 GetRequests alarm + Cost Anomaly Detection
- [x] Regenerate thumbnails with ffmpeg `--force` and re-sync (iter 19: 234/234 unique via `scripts/thumbs-cloud.py`, synced to S3)

## Phase 7 — Iterations 19–22: durations, pdf.js, content batch, HLS pipeline

- [x] Manifest durations for all 234 videos (`scripts/probe-durations.py`); badges show pre-play (iter 19)
- [x] pdf.js in-app viewer, vendored + lazy pages (iter 20); manifest-diff tool + download-status panel (iter 20)
- [x] Dataset starter pack + Khan/Saylor/R4DS catalog additions + Dec-2026 quarterly review (iter 21)
- [x] Startup helpers (PS1/launchd) + monthly SOURCES-review automation (iter 21)
- [x] HLS pipeline proven end-to-end: transcoder, player (native/hls.js), S3+CloudFront, live sample (iter 22)
- [x] Full-library HLS batch (`scripts/make-hls.py --all --upload`) — done iter 24 (234/234, 0 failures, live-verified)
- [ ] Light-theme pass (theme stub was removed in iter 13; needs a real design pass — deferred)