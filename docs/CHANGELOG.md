# Changelog

All notable changes to this project. Semantic-ish versioning: `YYYY.MM.DD-n`.

## Improvement loop — 2026-12-31

### Iteration 24 — Full-library HLS transcode complete (234/234)
`make-hls.py --all --upload` finished: **233 converted this run, 0 failures**,
~55 min wall (4 workers, streaming from CloudFront — the planned 7.57 GB local
restore was stopped at user request; cloud-only is the operating mode).
Verified: `data/hls.json` = 234 entries; S3 `hls/` prefix = 34,025 objects /
234 master playlists; live spot-checks (15.071 Session 9.4.05, 6.0002 lec15,
6.100L lec26) → playlists 200, segment Range → 206 TS sync bytes. Every
downloaded course video now streams via HLS in the player (mp4 fallback intact).
Phase ⑤ done at single-rendition 360p; multi-rendition ladder remains an
optional future enhancement to the same script.

### Iteration 23 — Light theme, remappable shortcuts, guardrails completed; library restore + full HLS batch in flight
- **Light theme** (`[data-theme="light"]`): full variable override set, verified
  ≥5.0:1 contrast on every text/surface pair (scripted calc; faint darkened to
  #66665c after a 4.44 marginal fail). Masthead ☀️/🌙 toggle, persisted
  (`ocw.theme`), applied pre-paint via inline head script (no flash).
- **Shortcut customization**: letter bindings (fullscreen/next/prev/done/notes)
  stored in `ocw.keys.v1`, read by the player; the `?` overlay's chips are
  click-to-rebind (capture next keypress). Player hints reflect live bindings.
- **Phase ④ completed**: S3 GetRequests spike alarm (100k/day, library bucket)
  deployed; **Cost Anomaly Detection** monitor (`ocw-account-anomaly`, account
  scoped) + IMMEDIATE subscription → alerts SNS topic ($5 impact threshold).
  SNS email subscription intentionally left unset (user decision — topic-only).
- **In flight:** `scripts/pull-library.py` restoring the full 7.57 GB library/
  from CloudFront (resumable, size-verified), then `scripts/make-hls.py --all
  --upload` (now parallel + upload-failure-tolerant + local cleanup) transcodes
  the remaining 233 videos. Completion + verification in the next entry.

### Iteration 22 — HLS pipeline proven end-to-end (Phase ⑤ stretch started)
- **`scripts/make-hls.py`**: transcodes manifest videos (local or cloud source)
  to single-rendition 360p HLS (libx264 ultrafast CRF28, 6 s segments),
  `--upload` syncs to `s3://…-library/hls/<rel>/`, maintains `data/hls.json`
  (video → HLS dir map). Resumable; `--all` converts the full library when run.
- **Player**: `data/hls.json`-mapped videos prefer HLS — native (Safari) →
  vendored hls.js 1.5.13 (MSE, `web/assets/vendor/`) → mp4 fallback on fatal
  error; instance destroyed on navigation. Captions/resume/progress unchanged.
- **Serving parity**: local `serve.py` `/hls/*` from `hls-out/` + `/hls.json`
  alias; cloud `hls/*` CloudFront behavior → library bucket (CDK, deployed).
  CI + `deploy-cloud.sh` sync `hls.json` like captions.
- **Sample shipped**: Session 1.1.01 (44 s) transcoded + uploaded; live
  verification: `master.m3u8` 200 (VOD, 5 segments), segment Range → 206 TS
  sync bytes ✓. Full-library transcode remains a batch run (~234 videos).

### Iteration 21 — Content/ops batch: dataset pack, Khan/Saylor/R4DS catalog additions, quarterly review, startup helpers, monthly automation
- **Dataset starter pack** (`scripts/fetch-datasets.py`): titanic/iris/tips/flights
  CSVs (73 KB) into `library/11-capstone-projects/datasets/` + scan-compatible
  manifest entries (6,635 → 6,640 files). Catalog resource `starter-datasets`.
- **Quarterly review (Dec 2026)** — catalog v2026.12.31-1 (61 → 65 resources,
  coverage gaps: none): **Khan Academy Intro to SQL** (free, no-account start)
  → SQL topic; **Saylor Spreadsheets** (free cert, account badged) → Excel;
  **R for Data Science 2e** (CC BY-NC-ND, r4ds.hadley.nz) → Visualization +
  new "Plotting (R)" subtopic it covers. CS50: no 2027 edition announced, 2026
  runs through 2027-06-30 (notes updated). Pro Git 3e in progress at
  progit3.com (2e stays canonical; note added). SOURCES.md rows 23–26 + review note.
- **Verified already-shipped:** auto-extract (516 materials PDFs in manifest),
  transcripts (52 files for 6.100L incl. PDF+WebVTT pairs; 15.071 captions
  double as transcripts) — backlog items closed with evidence.
- **Startup helpers:** `scripts/start-hub.ps1` (background start + browser;
  shortcut-into-Startup trick documented) + `scripts/ocw-hub.plist` (launchd).
- **Monthly automation** created (`aut_2cb5e8766001fXTF5lTVR2i2w4`, cron
  1st-of-month 09:00 IST): re-runs SOURCES watchlist checks, manifest-diff,
  merge tests; updates catalog/changelog when editions change. Next: 2027-01-01.

### Iteration 20 — pdf.js in-app viewer + download-status (manifest diff + progress panel)
- **pdf.js viewer** (`web/assets/vendor/pdfjs/`, vendored 4.4.168, Apache-2.0):
  lazy per-page canvas rendering via IntersectionObserver (900px prefetch),
  prev/next pager, iframe fallback on any failure. 300-page textbooks stay
  fluid; works local + cloud (assets ship in the web sync).
- **`scripts/manifest-diff.py`**: catalog `downloaded` expectations vs manifest
  presence per resource (exit 1 if any missing, `--json` supported). Current
  committed manifest: 12/12 present ✓.
- **Progress page download-status panel**: lists downloaded-catalog resources
  with zero files in the current index (client-side from catalog+manifest).

### Iteration 19 — Thumbnails regenerated (234/234 unique) + manifest durations (234/234)
Portable ffmpeg/ffprobe (gyan.dev essentials) used against the cloud library —
no local media tree needed.
- **`scripts/thumbs-cloud.py`** streams each manifest video from CloudFront,
  ffmpeg-grabs a frame at ~10 s (fallback 2/0) into `data/thumbs/`. Result:
  **234/234 unique images** (prod QA had found 208 foundations thumbs → 4 unique
  from shared t=0 slates). Synced to `s3://adityanair-ocw-library/thumb/`
  (12.9 MiB); live `/thumb/*` verified 200.
- **`scripts/probe-durations.py`** ffprobes all 234 videos (header-only reads),
  merges `dur` (seconds) into `data/manifest.json` (234/234). `scan.py` now
  preserves `dur` across rescans. Player up-next badges, video cards, topic
  "time left", and progress rows fall back to `f.dur` — duration badges now
  show before a video is ever played.

### Iteration 18 — Phase ③ completed (sign-in UI + authenticated smoke), Phase ④ guardrails, UX batch (PWA, keyboard help, mobile playlist)
- **Push + CI:** Iterations 17/17b pushed; CI green (merge tests gate) and the
  live site now serves `captions.json` (193 mapped) + CI-generated
  `sync-config.json`. Verified live.
- **Handler bug caught by smoke:** authenticated calls returned Lambda 404 —
  the handler read REST/v1 `event.httpMethod`, but HTTP APIs use payload
  format 2.0 (`requestContext.http.method`). Fixed + redeployed.
- **Phase ④ guardrails in `OcwcProgressStack`:** SNS `Alerts` topic, Lambda
  Errors alarm, API 5xx alarm, $25/mo budget (80% actual / 100% forecasted →
  SNS; alert-only budgets are free). Subscribe an email with
  `aws sns subscribe --topic-arn <AlertsTopicArn> --protocol email
  --notification-endpoint you@…` (confirm via inbox).
- **Sign-in UI** (`web/assets/js/auth.js`): zero-dependency Cognito REST
  (sign-up → email confirm → USER_PASSWORD_AUTH → refresh-on-expiry/401);
  masthead 👤 button + modal; pool client now allows SRP **and**
  USER_PASSWORD_AUTH (SPA-transit tradeoff documented in stack; SRP-only
  before any real user base). `sync.js` refactored onto `getIdToken()`
  with one refresh-retry on 401; listens for `ocw:signed-in`.
- **Authenticated smoke (real round-trip):** throwaway pool user → sign-in →
  GET empty → PUT 2 entries (`srvTs` stamped ✓) → GET reflects → oversize
  PUT → 413 ✓ → REFRESH_TOKEN_AUTH ✓ → user + items deleted (verified 0 left).
- **UX batch:** PWA app shell (`web/manifest.webmanifest`, `icon.svg`,
  network-first `sw.js` — media never cached, registered in `app.js`);
  keyboard-help overlay (`?` key) + player hints; mobile Up Next becomes a
  horizontal card strip (bottom-sheet style ≤700 px). Verified already-done
  and checked off: progress heatmap/KPIs/by-topic (v2), sandboxed mirrored-HTML
  doc iframes (QA #11).

### Iteration 17 — Windows/local-run fixes + caption wiring + UX quick wins + AWS Phase ③ backend (merge, sync stack, client)
Done on the Windows workstation (no `library/`, no AWS CLI — live S3/CloudFront used as the media source of truth for verification).

- **Track 1 — local-run manifest bug (found live) + Windows pass.** Starting
  `serve.py` on a machine without `library/` silently overwrote the committed
  6,635-file `data/manifest.json` with an empty one (startup + lazy-rescan
  paths called `scan.build_manifest()` unconditionally). Fixed: `scan.py`
  never overwrites a non-empty committed manifest when `library/` is absent
  (returns it instead); `POST /api/rescan` → `409` in that state; startup
  prints a warning. Verified: manifest MD5 unchanged across server start/requests.
  `thumbs.py` gained a cross-platform **ffmpeg backend** (frame at ~10 s,
  fallback seeks 2/0) preferred over macOS `qlmanage` — this also addresses the
  "t=0 copyright slate" duplicate-thumbnail QA item wherever ffmpeg exists.
  PowerShell twins added: `scripts/refresh.ps1`, `extract.ps1`, `thumbs.ps1`.
  Existing S3 thumbnails still need a `--force` regen on an ffmpeg machine.
- **Track 4 — captions actually wired (193/234 videos).** The player stubbed
  `captionFor()` same-folder/same-stem matching (0 hits: OCW ships captions as
  `<md5>_<youtubeId>.vtt/.srt` in `materials/site/static_resources/`). New
  **`data/captions.json`** maps video path → subtitle paths, built by exact
  pairing from the OCW leaf pages (`materials/site/pages/**/data.json` HTML
  names the mp4 + its caption file): `scan.py:build_captions()` regenerates it
  wherever `library/` exists; the initial artifact was generated against the
  live CloudFront library (193/194 leaves paired; the 41 unmapped videos are
  6.0002/6.100L, which have almost no sidecars). Player: map-first, normalized-
  stem fallback (catches 6.100L's lone caption), **client-side SRT→VTT**
  conversion to blob URLs (works local + S3 identically), multiple `<track>`s
  with the first defaulted. `serve.py` aliases `/captions.json`; CI +
  `deploy-cloud.sh` sync it next to the manifest.
- **Track 4 — prod-QA quick wins:** progress pill now reads
  "N done · M in progress" (was cryptic "1/0"); `dispName()` strips `<md5>_`
  prefixes and falls back to the owning course title for hash+YouTube-id-only
  names (252 hashed PDFs); chip bar fades whichever edge still overflows and
  scroll-scues the active chip into view (scrollbar stays hidden);
  masthead search clears on navigation; `--faint` lightened `#74747e`→`#8b8b95`
  (4.08:1 → 5.59:1 on panel, WCAG AA ✓); no-JS/file fallback + load-error
  screens now point at the live URL and Windows commands.
- **Track 3 — AWS Phase ③ progress sync: backend + merge + client wiring.**
  - `cdk/lib/progress-merge.ts`: pure, unit-tested merge per the re-evaluation
    spec — per-entry LWW, ±5 s tie window broken by server `srvTs`, canonical-
    JSON final tiebreak (commutative/idempotent), tombstones + TTL GC, 10 KB
    entry cap, field-whitelist sanitizer with future-ts clamping, delta diff.
    Tests: `cdk/test/progress-merge.test.ts` (**10/10 pass**, run in CI before deploy).
  - `cdk/lambda/progress/handler.ts`: GET (full store) / PUT (≤10 KB delta,
    per-entry merge against DynamoDB) behind the JWT authorizer; stamps
    `srvTs` on receipt. Item per entry: PK `USER#<sub>`, SK `FILE#<path>` / `RES#<id>`.
  - `cdk/lib/progress-stack.ts` (`OcwcProgressStack`): Cognito pool+client
    (SRP, 1 h tokens, 30 d refresh), DynamoDB on-demand + PITR, arm64 Lambda
    (`reservedConcurrentExecutions: 2` hard ceiling), HTTP API with
    `HttpUserPoolAuthorizer`, CORS locked to the site origin, stage throttle
    40 burst / 20 rate. `cdk synth` verified (template assertions checked).
  - Browser: `web/assets/js/progress-merge.mjs` (parity-tested mirror —
    `node --test web/assets/js/progress-merge.test.mjs`, 7/7) +
    `web/assets/js/sync.js` (pull-merge-push-delta, chunked ≤10 KB, debounced
    on `ocw:progress-saved`, tombstones persisted). Inert unless CI-generated
    `/sync-config.json` + token exist — signed-out stays localStorage-only.
  - CI: merge tests + `tsc` gate the deploy; CDK outputs generate
    `web/sync-config.json` before the S3 sync. (`web/sync-config.json` gitignored.)
  - **Deployed 2026-12-31** (same day, via CDK with CLI profile `ocw` — this
    workstation's `default` profile holds only placeholder keys): endpoint
    `https://z7gkuq7bvd.execute-api.us-east-1.amazonaws.com`, pool
    `us-east-1_phootz2Wu`, table `ocw-progress`. Smoke: unauthenticated
    GET/PUT `/progress` → 401 ✓. Ops quirk found: the deployed template carried
    PITR + `ReservedConcurrentExecutions: 2`, but the created resources didn't
    pick them up — applied via CLI (`lambda put-function-concurrency`,
    `dynamodb update-continuous-backups`), verified live (PITR ENABLED 35 d,
    reserved = 2). Watch for the same on CI deploys of this stack.
  - **Not yet:** sign-in UI/token provisioning (backend accepts any pool ID
    token; store it as `ocw.sync.idToken`), authenticated round-trip smoke
    (needs an SRP-capable test harness or the sign-in UI), Phase ④ budget/alarms.
    A future push re-deploys all stacks via the existing OIDC workflow (idempotent).
- **Local caveat (unchanged):** this workstation has no `library/` — local hub
  serves UI/catalog/committed-manifest/captions with media 404s; the live site
  remains the full-media experience until the 7.57 GB tree is restored here.

### Iteration 16 — AWS Pattern 2 go-live: Phases ①+② deployed, CI/CD green, production QA passed
- **Phase ① (static+media)** — `cdk/` TypeScript project: `cert-stack` (ACM for
  `opencourseware.adityanair.tech`) + `hub-stack` (OAC-locked web + library buckets,
  single distribution with `/media/*` + `/thumb/*` library origins, Range/206 passthrough).
  `web/assets/js/api.js` went dual-mode: `/catalog.json` + `/manifest.json` work both
  locally (serve.py) and in the cloud (static S3 root); `health`/`rescan` are local-only
  and the rescan button self-removes in cloud mode. `scripts/deploy-cloud.sh` syncs
  web + thumbs + library (7.1 GB, resumable) with `--web-only` fast-iteration flag.
- **Phase ② (CI/CD)** — `.github/workflows/deploy.yml`: push to `main` → GitHub OIDC
  (no static keys, role trust pinned to this repo's main) → `cdk deploy --all` →
  S3 sync (web/, catalog.json, manifest.json as committed artifact) → CloudFront
  `/*` invalidation. Concurrency-grouped, `workflow_dispatch` available.
- **OIDC debug saga (runs #1–#2 "Not authorized")** — a temporary debug step dumped
  the JWT claims + signing-chain thumbprint: root cause is that GitHub's `sub` claim
  carries unique-ID suffixes (`repo:OWNER@123/REPO@456:ref:refs/heads/main`). Trust
  policy updated to accept both suffixed and bare forms; debug step removed.
  **Run #3 green (2026-12-30 19:05 UTC)** — first fully automated production deploy.
- **Library sync verified** — `deploy-cloud.sh` full run: 6,642 objects / 7.57 GB media
  + 234 thumbs in S3; local↔cloud parity checked (manifest byte-identical to the S3
  copy; `/media/*` Range request → **206** through CloudFront; thumbs 200).
- **Production verification** — index / catalog.json / manifest.json / JS / CSS all 200
  via CloudFront; cert ISSUED; alias active; `/api/*` correctly absent (static build).
- **Visual QA — Muse Ember 1.1 subagent** (image-capable; the orchestrating model
  can't accept image input): **verdict HEALTHY**. Home (hero + 12 topic cards), topic
  coverage matrix, **real video playback** (Session 1.1.01 played to ~3 s, `readyState=4`,
  206 streaming), PDF doc view (Chrome viewer + download/new-tab links), **zero console
  errors, zero failed network requests** (24–27 req captures), mobile 390px clean with
  working continue-watching. One caveat was a browser-extension popup, not site code.
- **QA defect triage (all non-blocking, parked in BACKLOG):** ① "My progress 1/0" pill =
  in-progress/completed — correct math, confusing label; ② playlist thumbs byte-identical
  **locally** (md5-verified: 208 foundations thumbs → 4 unique; every 15.071 session
  shares its t=0 frame — sharpens the existing "thumbs from a few seconds in" item;
  6.100L is fine at 21/26 unique); ③ hashed OCW PDF filenames shown raw in doc titles;
  ④ pill nav overflows the right edge (desktop + mobile). QA's "missing sidebar/rings"
  note was stale pre-v2 docs — the pill nav *is* the iteration 10–13 design, not a regression.

## Improvement loop — 2026-12-30

### Iteration 15 — Pattern 2 chosen + full AWS architecture re-evaluation
- User selected **Pattern 2 ("Proper Cloud")** as the deployment target. Before building,
  every decision was re-evaluated: 3 parallel research subagents (NVIDIA-2 Nemotron Super
  VL, NVIDIA Nemotron Super VL, NVIDIA-2 Qwen4 35B-A3B) re-verified Dec-2026 pricing
  against live AWS pages; headline corrections independently spot-checked against the
  official pricing pages. Output: **`docs/AWS-RE-EVALUATION.md`** (15-decision verdict
  table, corrected cost model, platform alternatives, risk register, sources).
- **Cost corrections:** Pattern 2 ≈ **$1/mo** (not $1–20) — CloudFront's 1 TB + 10M
  requests/mo is a *perpetual* always-free tier, so 300 GB/mo egress is $0 even after
  credits expire; Lightsail = **$12/mo** (not ~$20); Cognito free tier = **10K MAU**
  (not 50K; non-expiring, Lite/Essentials; Identity Pools free). User's $120+ credits
  cover ~10 years at ≈$1/mo.
- **KEEP verdicts (verified):** serverless platform — Amplify rejected ($20–45/mo at
  300 GB; Basic stops serving at 100 GB), App Runner rejected (**closed to new customers
  Apr 30, 2026**), Fargate+ALB rejected (~$50/mo floor); 2 CloudFront distributions
  (no per-distribution fee; independent cache semantics); direct MP4 + Range (CloudFront
  caches 206s per-range); OAC (+ new SourceArn bucket-policy recipe — OAC alone doesn't
  lock the bucket); API GW HTTP API — **Function URLs rejected: no JWT authorizer**
  (only AWS_IAM/NONE); Lambda arm64, no provisioned concurrency; DynamoDB on-demand with
  refined merge spec (per-entry LWW, server-time tiebreak, tombstones, 10 KB cap);
  CDK-TS (rationale corrected — constructs, not "same language as frontend"); GitHub
  Actions OIDC; 5-phase plan + tweak (pure unit-tested TS merge function in Phase 1/2).
- **REVERSED/UPDATED:** Standard-IA lifecycle **dropped** (net-negative at 7.1 GB —
  128 KB min-object charge penalizes the thumbnail fleet); $10 → **$25 budget** + Cost
  Anomaly Detection (both free); guardrail set expanded (reserved-concurrency cost
  ceiling, stage throttle, in-Lambda Zod validation, CORS lock, S3 GetRequests alarm);
  CloudFront **flat-rate plan trap** documented (Free = 100 GB/distro < 300 GB target —
  stay pay-as-you-go); **API Portal trap** flagged ($40/mo min); new build gaps: `/api/*`
  path-based routing to the API GW origin, OAC=REST origins (hash routing already
  sidesteps ErrorDocument), DynamoDB free-tier wording (WCU/RCU free = provisioned only).
- Patched `docs/AWS-ARCHITECTURE.md` (banner + all stale numbers), both SVG diagrams
  ($12/mo, ≈$1/mo, 10K MAU, $25 budget, Standard class) + viewer, README costs.

### Iteration 14 — AWS deployment architecture plan (docs + diagrams)
- Researched two fully-functional AWS deployment patterns for the hub, with verified
  Dec-2026 us-east-1 pricing → **`docs/AWS-ARCHITECTURE.md`**.
- **Pattern 1 "One Box" (simple & cheap):** Lightsail 2 GB bundle (~$20/mo flat, 3 TB
  transfer included) running Caddy (auto-TLS) → systemd `serve.py` on 127.0.0.1:8765.
  EC2 rejected (egress + IPv4 fees); S3-hybrid rejected for this pattern (would force a
  server rewrite). 13-step deployment outline; 3 small code fixes: ffmpeg thumbnail
  backend (qlmanage is macOS-only), guard/disable unauthenticated `POST /api/rescan`,
  bind behind Caddy.
- **Pattern 2 "Proper Cloud" (mildly complicated, portfolio-grade):** fully serverless —
  S3 + CloudFront (Origin Access Control) for web/media/thumbs as build artifacts;
  API Gateway HTTP API + Lambda + DynamoDB + Cognito **only** for progress sync (solves
  the localStorage-only limitation); CDK (TypeScript) IaC; GitHub Actions OIDC CI/CD;
  ~$1–20/mo metered at ~100 users/day; 5-phase roadmap. No VPC/ECS/ALB/RDS (cost-justified).
- **Recommendation:** Pattern 1 first → evolve into Pattern 2; migration is an upload,
  not a rewrite (app is already CDN-friendly: origin-relative URLs, hash routing,
  Range-correct media).
- Visual diagrams: `docs/diagrams/pattern-1-lightsail.svg` +
  `pattern-2-serverless.svg`, side-by-side viewer `docs/diagrams/index.html`.

### Iteration 13 — Dead-code & junk cleanup (pre-commit audit)
- Full audit before the first push: every module export cross-referenced against imports,
  every CSS class cross-referenced against HTML/JS usage (167 classes scanned), file/folder
  junk sweep.
- **Dead JS removed:** `state.js` — `lastWatched`, `prettyName`, `initTheme`/`toggleTheme`
  + `TKEY` (theme was a stub); `ui.js` — `ringSVG` + dead `fmtBytes`/`fmtTime` re-export;
  un-exported what nothing imports (`KIND_ICON`, `getJSON`).
- **Dead UI removed:** the ◐ theme button stub (toast-only handler, QA-flagged in
  iteration 10; BACKLOG item closed — a real light theme would re-add rules + toggle).
- **Dead CSS removed:** `.tmp-note`, `.stat-row` (×3, orphaned by iteration 11), `.ring`
  (orphaned by the ringSVG removal), `.mb4`.
- **Bug fixed:** `emptyState()` emitted `mt-2`/`mt-4` but the scale defines `mt2`–`mt4`
  (no hyphen) — those margins never applied; class names corrected.
- **Junk removed:** root `.DS_Store`, empty `web/assets/img/`. Empty `library/<topic>/`
  folders kept deliberately (download scaffolding, gitignored).
- Verified: `node --check` ×7, zero dangling references, CSS dead-class re-audit clean.

### Iteration 12 — Per-device progress: explicit profile identity (isolation-only)
- Context: progress already lives in each browser's localStorage (`ocw.progress.v1`), so
  it is *de facto* per-profile — but nothing told the viewer which profile they were in,
  and its ephemeral nature (lost on browser-data clear) was undocumented. Decision:
  keep the zero-server model (option "browser-profile isolation only"); no server state.
- `state.js`: device identity helpers — `detectDevice()` (OS · browser from UA, with
  iPad/maxTouchPoints handling), `deviceName()` (custom label or auto), `setDeviceName()`
  (persisted in `ocw.device.name`, 40-char cap, empty = back to auto; safe in private
  mode).
- Footer: new **🖥 device badge** (`index.html` + `app.js renderChrome`) shows the current
  profile name; click → prompt → rename → toast. Tooltip states the full model: this
  browser profile only, no sync across devices/profiles, export = backup.
- Docs: README gains a "Progress & devices" section; ARCHITECTURE's progress-model section
  documents per-profile isolation, the label key, and export/import as the move mechanism.
- **QA (Muse Ember 1.1 subagent): SHIP.** Desktop footer row intact (`🖥 Mac · Chrome ·
  💾 … · Export · Import`); rename → toast → persisted across reload; empty-name resets to
  auto; 390px mobile wraps cleanly with zero horizontal overflow; 0 console entries.
  Isolation demonstrated live: the QA browser's *empty* profile showed `My progress 0/0`
  while the user's profile kept `2/2` + all 5 progress files — untouched by rename/reset.

### Iteration 11 — Learner-first Home (de-populate the first screen)
- UX review: a brand-new visitor faced an inventory paragraph (file counts, GB, catalog
  version), a 4-card stats row, and 12 topic cards all shouting "0% covered" — before any
  "where do I begin?" affordance (rails/hero only exist *after* progress). Reframed Home
  from "collection browser" to "learning path"; nothing removed from the app, everything
  power-user demoted to states/toggles/footer.
- **One actionable hero** (`views.js renderHome`): resume card when progress exists;
  otherwise a **"Start here"** card — data-driven flagship detection (local course with
  the most lessons → MIT 15.071, Lesson 1 of 193) with real thumbnail + "▶ Start lesson 1".
- **Merged rails:** "Continue watching" + "Recently watched" → one "Jump back in" rail
  (in-progress first, deduped, capped 12). "Because you started …" gated behind ≥5 videos
  touched.
- **Stats out of the hero:** inventory paragraph + stats row deleted — counts and catalog
  version already live in the footer (`app.js` libStats); quality-policy note already
  appears on Watch/Online pages.
- **Progressive-disclosure topic cards:** unstarted cards show icon + name + blurb +
  "🎬 N videos · ▶ Start" (or "🌐 N free online resources"); % badge, progress bar and
  detailed meta (📄 counts, 🎯 CWH mapping) appear only once `topicStarted(t)` (new helper:
  any watched file under the topic's localPaths).
- `node --check` clean; served asset verified. Visual QA delegated to the **Muse Ember
  1.1 subagent** (fresh-user + returning-user states, hero click-through, rail gate,
  console hygiene).
- **QA round 1:** fresh-user home **PASS** — "Start learning." + subline, Start-here hero
  with a real first frame (bipartite-matching slide), no stats row/rails/0% bars, footer
  stats + catalog version intact; hero → watch (193-lesson playlist) → play → resume hero
  loop works; 0 console entries, 49/49+1×206 requests clean, 20/20 `/thumb` 200s.
  Verdict *don't ship* on four defects → all addressed:
  1. Subline said "card **above**" while the hero sits **below** it → reworded
     ("Start with the card below, or browse by topic.").
  2. Topics sharing one video folder (visualization ← `ae-unit7` → same 15.071 videos)
     rendered a "0%" badge + 0-width bar after one watched video → `%`/bar now gated on
     `pct > 0` (detailed meta still honest for genuinely-started topics).
  3. Half-clipped bottom line on 3-line topic-card blurbs (fractional clamp height) →
     explicit `line-height:1.5` + `max-height:4.5em` on `.topic-card .blurb` so the
     clamp always cuts on a line boundary.
  4. "Jump back in" rail empty with exactly one history item → **intended**: the resume
     hero *is* the newest item and the rail dedupes it (duplicating the card is worse);
     the rail appears at ≥2 distinct history items.
- **QA round 2 (Muse Ember 1.1 subagent): SHIP.** All four fixes verified visually + in
  DOM: no 0% badges/bars on any topic card; subline reads "Start with the card below…";
  blurbs clamp on line boundaries (computed `max-height` = 3 × line-height); the
  Jump-back-in rail appears exactly when a 2nd distinct history item exists (hero deduped,
  real thumbnail + duration badge), "Because you started…" still gated (<5 touched);
  fresh state clean after `localStorage.clear()`. Hygiene: 0 console entries, 62×200 +
  2×206 (video ranges), 22/22 `/thumb` → 200, 0 responses ≥400. Residual cosmetic notes
  (non-blocking): a 1-item rail row looks sparse; topic meta text stays small/grey.

### Iteration 10 — Real video thumbnails (no AI, no image input)
- Video cards previously showed only procedural gradients (`thumbGrad`). They now overlay
  **real first frames** extracted from the actual library videos — deterministic frame
  extraction via macOS Quick Look (`qlmanage`), zero dependencies, **no AI model and no
  image input anywhere in the pipeline**.
- `server/thumbs.py` (new): extracts one 480px PNG per video into `data/thumbs/<relpath>.png`
  (atomic stage+rename, parallel `--jobs`, `--force` to regenerate). Batch-warmed all
  **234/234** library videos in 35s (~33 MB total).
- `server/serve.py`: new `GET /thumb/<path>` route — serves the cached frame with
  ETag + 304 revalidation and 1h browser cache; image files serve themselves; anything
  else 404s so the UI keeps its gradient fallback. Traversal-guarded via `_safe()`.
- Web UI: `thumbImg()` primitive (`ui.js`) renders `<img class="timg" loading="lazy"
  onerror="this.remove()">` over the inline gradient — if a frame is ever missing the
  img removes itself and the gradient shows through (`.timg`/`.pglyph` in `style.css`;
  play glyph + duration/progress badges stay layered above the frame). Wired into Home
  rails, the Continue-watching hero (`views.js`) and the Watch "Up next" rail (`player.js`).
- `scripts/thumbs.sh` (new) wraps batch generation; `.gitignore` excludes `data/thumbs/`
  (regenerable); README + ARCHITECTURE route table updated.

### Verification (Iteration 10)
- HTTP-level (orchestrating model, image-free): first request generates on demand
  (200 · image/png · 480×270 · 0.25s), cached request 1ms, `If-None-Match` → 304,
  non-video/traversal/missing → 404; all 234 frames cached and spot-served across topics;
  `py_compile` + `node --check` clean on every touched file.
- Visual QA delegated to a **Muse Ember 1.1 subagent** (`opencode/muse-ember-1.1-free`,
  image-capable) per the established pattern (iteration 4): the orchestrating model
  (nvidia/qwen4-35b-a3b) cannot accept image input, so all snapshot interpretation happens
  in the subagent. **Verdict: ship** (re-verified after a server restart mid-QA):
  - Watch "Up next": **26/26** real frames — lecturer at chalkboard, classroom with
    projector screen, etc.; 3 lectures show the genuine MIT-red copyright slate (first
    frame, parked in BACKLOG). ▶ glyph + duration/progress badges correctly layered,
    no stretching, 0 broken images after full scroll.
  - Home: after ~7s of playback, the Continue hero + "Continue watching" rail show the
    same real frame ("BISECTION SEARCH" slide) with correct resume text.
  - Network/console: **26/26 `/thumb` requests → HTTP 200**, 0 failures, 0 console
    entries; topic pages issue no `/thumb` requests (icon cards by design).
  - Light-theme checkpoint blocked by the pre-existing ◐ stub (toast-only handler, no
    `[data-theme="light"]` rules) — unrelated to thumbnails; parked in BACKLOG.
  - Post-QA polish: stronger dual text-shadow on `.pglyph` (QA noted low contrast of the
    bare glyph over bright slides). Non-blocking findings (slate first frames, duration
    badges need prior playback) parked in BACKLOG.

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