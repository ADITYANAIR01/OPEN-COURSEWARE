# Backlog — parked improvement ideas

Self-improvement loop: pick an item → implement → log in CHANGELOG → bump catalog version if data changed.

## Content
- [ ] Auto-extract: after downloads finish, run `extract.sh` and verify lecture-note PDFs appear in browse views
- [ ] Dataset starter pack: script to pull 3–5 small open CSVs (UCI/data.gov) into `library/11-capstone-projects/datasets/`
- [ ] Evaluate OpenLearn / Saylor / OLI / Khan Academy for Excel + SQL video gaps (research watchlist in SOURCES.md)
- [ ] Quarterly catalog review: 2027 course editions (CS50 2027, PL-300 updates, Pro Git 3e)
- [ ] Subtitles/transcripts for MIT courses (OCW offers transcript PDFs — could fetch into materials)
- [ ] R-track supplement: 15.071 uses R; add a free R course (e.g., R for Data Science book) if demand shows

## Hub / UX
- [ ] Watch-stats page: per-topic time/completion heatmap from progress store
- [ ] pdf.js in-app for better PDF rendering + page navigation
- [ ] Subtitle track support for local videos (sidecar .vtt)
- [ ] Light-theme polish pass (contrast audit on badges/rings)
- [ ] Mobile player layout (playlist as bottom sheet)
- [ ] Keyboard help overlay (?) + shortcut customization
- [x] "Surprise me" button: random unwatched video from anywhere in the library (done — home hero 🎲)
- [x] Export/import progress as JSON (sidebar ⬇ Export / ⬆ Import with confirm — done)
- [ ] Download-status panel in UI (needs a small bridge to Prism or manifest-diff heuristics: expected vs present files per resource)
- [ ] Offline PWA manifest + service worker (true offline app shell)
- [ ] Wire caption tracks into the player: library already ships 417 `.vtt` + 208 `.srt` sidecars (MIT courses) — add `<track>` to `<video>` and convert `.srt`→WebVTT (QA #8; extends the subtitle item above)
- [ ] Sandbox mirrored-HTML doc iframes so OCW tracking scripts don't fire in-page (QA #11)
- [ ] UI polish bundle: clear/blur sidebar search on route change · stop sidebar topic-label truncation · mobile-drawer scrim/close affordance (QA #10)
- [ ] Contrast pass: light `--text-faint`/`--offline` and dark `--text-faint` sit near/below WCAG AA for small text (QA #9; extends the light-theme item above)
- [ ] Thumbnails from a few seconds in, not t=0: a few MIT lectures open on a solid red copyright slate, so their first-frame thumbnail looks like a flat placeholder (QA iteration 10). qlmanage can't seek; an optional `server/thumbs.py` backend using AVAssetImageGenerator (`swiftc` is present at /usr/bin/swiftc) could grab a frame at ~5-8% of duration, keeping qlmanage as the zero-dependency fallback
- [ ] Up-next duration badges only appear after a video has been played once (duration is unknown until probed). Probe durations server-side (AVFoundation via swift, or ffprobe if installed) and ship them in the manifest to light up every badge
- [x] ◐ theme-button stub removed in iteration 13 cleanup (it was toast-only). A future real light theme needs new `[data-theme="light"]` rules in style.css + a toggle again (see the light-theme/contrast items above)

## Ops
- [x] `git init` + first commit (done — branch `main`; `library/` + generated manifest gitignored)
- [ ] **AWS Pattern 2 deployment (CHOSEN Dec 2026)** per `docs/AWS-ARCHITECTURE.md` + `docs/AWS-RE-EVALUATION.md` — serverless S3+CloudFront+Lambda, ≈$1/mo. Phases: ① static+media (CDK stack, OAC buckets, 2 dists, ACM, R53) → ② CI/CD+IaC (GitHub Actions OIDC) → ③ Cognito+DynamoDB progress sync (extract merge logic as pure unit-tested TS first) → ④ guardrails ($25 budget, alarms, reserved-concurrency cap) → ⑤ HLS stretch. Frontend fixes: `/api/*` path-based routing → API GW origin; `api.js` URL builders → CloudFront domain. Keep ffmpeg thumbnail path in `server/thumbs.py` working for CI-time thumb generation. (Pattern 1 Lightsail $12/mo remains the fallback staging box.)
- [ ] Launchd/shortcut helper to start the server on login (optional)
- [ ] Manifest diff tool: catalog `localPath` expectations vs actual files → "missing downloads" report
- [ ] Automation: monthly reminder task to re-run SOURCES watchlist checks