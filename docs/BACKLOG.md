# Backlog — parked improvement ideas

Self-improvement loop: pick an item → implement → log in CHANGELOG → bump catalog version if data changed.

## Content
- [x] Auto-extract: after downloads finish, run `extract.sh` and verify lecture-note PDFs appear in browse views (verified iter 21: 516 materials/site PDFs in manifest)
- [x] Dataset starter pack: script to pull 3–5 small open CSVs (UCI/data.gov) into `library/11-capstone-projects/datasets/` — iter 21: `scripts/fetch-datasets.py` (titanic/iris/tips/flights, seaborn-data) + manifest entries + catalog resource
- [x] Evaluate OpenLearn / Saylor / OLI / Khan Academy for Excel + SQL video gaps (research watchlist in SOURCES.md) — iter 21: Khan SQL + Saylor Spreadsheets added; OpenLearn/OLI no better fit this cycle (SOURCES rows 23–24)
- [x] Quarterly catalog review: 2027 course editions (CS50 2027, PL-300 updates, Pro Git 3e) — Dec 2026 review done iter 21 (CS50: no 2027 yet, 2026 through 2027-06-30; Pro Git 3e in progress); recurring via monthly automation
- [x] Subtitles/transcripts for MIT courses (OCW offers transcript PDFs — could fetch into materials) — verified iter 21: 52 transcript files already in library (6.100L PDF+WebVTT pairs; 15.071 captions double as transcripts)
- [x] R-track supplement: 15.071 uses R; add a free R course (e.g., R for Data Science book) if demand shows — iter 21: R4DS 2e (CC BY-NC-ND) added + "Plotting (R)" subtopic

## Hub / UX
- [x] Watch-stats page: per-topic time/completion heatmap from progress store (shipped in v2: KPIs + 18-week activity heatmap + streak + by-topic rows on #/progress)
- [x] pdf.js in-app for better PDF rendering + page navigation — iter 20: vendored pdf.js 4.4.168, lazy canvas pages, pager, iframe fallback
- [x] Subtitle track support for local videos (sidecar .vtt) — done iter 17 via data/captions.json (193/234 videos mapped from OCW leaf pages) + client-side SRT→VTT; fallback stem-match for the rest
- [x] Light-theme polish pass (contrast audit on badges/rings) — iter 23: full light theme shipped (all text pairs ≥5.0:1 scripted-verified), masthead toggle, persisted, no-flash init
- [x] Mobile player layout (playlist as bottom sheet) — iter 18: horizontal card strip ≤700px
- [x] Keyboard help overlay (?) + shortcut customization — iter 18 overlay; iter 23: letter bindings remappable from the overlay (persisted `ocw.keys.v1`, player + hints read live values)
- [x] "Surprise me" button: random unwatched video from anywhere in the library (done — home hero 🎲)
- [x] Export/import progress as JSON (sidebar ⬇ Export / ⬆ Import with confirm — done)
- [x] Download-status panel in UI (needs a small bridge to Prism or manifest-diff heuristics: expected vs present files per resource) — iter 20: `scripts/manifest-diff.py` (CLI/JSON, exit-code) + client-side missing-downloads panel on #/progress from catalog+manifest
- [x] Offline PWA manifest + service worker (true offline app shell) — iter 18: manifest + network-first SW (shell/JSON cached as offline fallback; media never cached)
- [x] Wire caption tracks into the player: library already ships 417 `.vtt` + 208 `.srt` sidecars (MIT courses) — add `<track>` to `<video>` and convert `.srt`→WebVTT (QA #8; done iter 17 — captions.json exact-pairing map + client-side SRT→VTT blob conversion, local & cloud parity)
- [x] Sandbox mirrored-HTML doc iframes so OCW tracking scripts don't fire in-page (QA #11) — verified iter 18: doc HTML iframes carry `sandbox="allow-scripts allow-modals"`
- [x] UI polish bundle: clear/blur sidebar search on route change · stop sidebar topic-label truncation · mobile-drawer scrim/close affordance (QA #10; done iter 17 for the v2 masthead search — cleared on navigation; v2 has no sidebar labels/drawer, items now moot)
- [x] Contrast pass: light `--text-faint`/`--offline` and dark `--text-faint` sit near/below WCAG AA for small text (QA #9; done iter 17 — dark `--faint` #74747e→#8b8b95 = 5.59:1 on panel ✓; light theme was removed in iter 13, so the light half is moot)
- [x] Cloud-build polish: `index.html` no-JS fallback still says "run serve.py on 127.0.0.1:8765" — should point at the live URL (or be build-mode conditional) when served from S3/CloudFront (done iter 17 — fallback + load-error now link the live site and give Windows commands)
- [x] Thumbnails from a few seconds in, not t=0 (QA iteration 10/16) — **done iter 19:** ffmpeg seeked backend (iter 17) + full regen via `scripts/thumbs-cloud.py` streaming from the CDN: 234/234 unique images (was 4 unique for 208), synced to S3, live-verified
- [x] Progress-pill label clarity: "My progress 1/0" is in-progress/completed — correct math but reads like a broken fraction; clarify wording or use icons (prod QA iteration 16; done iter 17 — "N done · M in progress" + title tooltip)
- [x] Doc view: hashed OCW PDF filenames shown raw in titles/breadcrumbs ("0dd65f… Cks6Wn29TLg"); extend `dispName()` cleanup or prefer catalog titles when available (prod QA iteration 16; done iter 17 — md5-prefix strip + owner-resource title fallback)
- [x] Pill nav overflows the right edge on desktop and 390px mobile (scrollable but poor discoverability); add a scroll affordance/fade or wrap (prod QA iteration 16; done iter 17 — edge fades via mask + active-chip scroll-into-view)
- [x] Up-next duration badges only appear after a video has been played once (duration is unknown until probed). — **done iter 19:** `scripts/probe-durations.py` ffprobes all 234 videos into `manifest.dur` (scan.py preserves on rescan); cards/up-next/topic-time-left/progress rows show durations pre-play
- [x] ◐ theme-button stub removed in iteration 13 cleanup (it was toast-only). A future real light theme needs new `[data-theme="light"]` rules in style.css + a toggle again (see the light-theme/contrast items above)

## Ops
- [x] `git init` + first commit (done — branch `main`; `library/` + generated manifest gitignored)
- [~] **AWS Pattern 2 deployment (CHOSEN Dec 2026)** per `docs/AWS-ARCHITECTURE.md` + `docs/AWS-RE-EVALUATION.md` — serverless S3+CloudFront+Lambda, ≈$1/mo.
  - [x] ① static+media: CDK stacks deployed — ACM cert ISSUED, alias live at `opencourseware.adityanair.tech`, OAC-locked web + library buckets, `media/*`/`thumb/*` origins (Range → 206 verified); library 6,642 objects / 7.57 GB + 234 thumbs synced via `scripts/deploy-cloud.sh`
  - [x] ② CI/CD+IaC: GitHub Actions OIDC workflow **green (run #3)** after trust-policy fix — GitHub's `sub` claim carries unique-ID suffixes (`repo:OWNER@123/REPO@456:ref:refs/heads/main`); policy now accepts suffixed + bare forms pinned to this repo's main. Every push → CDK deploy + S3 sync (web, catalog, manifest) + CloudFront invalidation
  - [x] ③ Cognito+DynamoDB progress sync — **complete iter 18:** deployed 2026-12-31 (endpoint `https://z7gkuq7bvd.execute-api.us-east-1.amazonaws.com`); sign-in UI shipped (`auth.js`, USER_PASSWORD_AUTH + refresh); authenticated round-trip smoke passed (sign-in → GET → PUT w/ srvTs → GET → 413 oversize → refresh → cleanup verified). Handler payload-2.0 method bug found+fixed by the smoke.
  - [x] ④ guardrails — **complete iter 23:** SNS topic + Lambda/API/S3-spike alarms + $25 budget + Cost Anomaly monitor & IMMEDIATE SNS subscription ($5 threshold) deployed; reserved-concurrency/throttle/CORS/CI-gate from iter 17–18. Email subscription intentionally unset (user decision; subscribe anytime with `aws sns subscribe`)
  - [~] ⑤ HLS stretch — **iter 22: pipeline proven end-to-end** (`scripts/make-hls.py` + player native/hls.js/mp4 fallback + S3 `hls/` prefix + CloudFront `hls/*` behavior; sample Session 1.1.01 live-verified). **Remaining:** full-library batch transcode (`make-hls.py --all --upload`, resumable, hours) + multi-rendition ladder if desired; watch S3 storage/egress cost (still ~$1/mo scale at 300 GB/mo free egress)
  - [~] Frontend fixes: `/api/*` path-based routing → API GW origin (done iter 17 via dedicated API endpoint in `/sync-config.json`, not CloudFront path routing — avoids caching/auth conflicts on the distribution); `api.js` URL builders → CloudFront domain (already origin-relative ✓). Keep ffmpeg thumbnail path in `server/thumbs.py` working for CI-time thumb generation (backend shipped iter 17; CI-time generation not yet wired). (Pattern 1 Lightsail $12/mo remains the fallback staging box.)
- [x] Launchd/shortcut helper to start the server on login (optional) — iter 21: `scripts/start-hub.ps1` (+ Startup-folder shortcut trick) and `scripts/ocw-hub.plist` (launchd, edit paths then bootstrap)
- [x] Manifest diff tool: catalog `localPath` expectations vs actual files → "missing downloads" report — iter 20: `scripts/manifest-diff.py` + progress-page panel
- [x] Automation: monthly reminder task to re-run SOURCES watchlist checks — iter 21: cron automation `aut_2cb5e8766001fXTF5lTVR2i2w4` (1st monthly 09:00 IST, next 2027-01-01)