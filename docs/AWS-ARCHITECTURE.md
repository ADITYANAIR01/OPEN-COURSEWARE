# AWS Architecture — OpenCourseware Hub

Two deployment patterns for putting the hub on AWS, researched with verified Dec-2026
pricing (us-east-1). Both are fully functional; they differ in operational shape.

| | **Pattern 1 — "One Box"** | **Pattern 2 — "Proper Cloud"** |
|---|---|---|
| Shape | Single Lightsail instance, everything local | Fully serverless: S3 + CloudFront + Lambda |
| Monthly cost | **~$20 flat** (3 TB transfer included) | **~$1–20** metered (often ~$1–3 at low traffic) |
| Complication | Near-zero — runs like your Mac | Mildly complicated — IaC, CI/CD, auth |
| Changes to code | 3 small fixes | Same 3 fixes + S3/manifest build pipeline + optional sync |
| Best for | Personal use, fastest path online | Portfolio / scalability / cross-device sync |

---

## Pattern 1 — Simple & Cheap ("One Box", Lightsail)

### Why Lightsail over EC2
- Video streaming makes **per-GB egress the real cost**. EC2 charges $0.09/GB over
  100 GB (300 GB/mo of viewing ≈ $27 extra) + $3.65/mo IPv4 fee. Lightsail's 2 GB
  bundle includes **~3 TB transfer** → effectively $0 egress at personal scale.
- EC2 t4g.small totals ~$17.51/mo *before* egress — only ~$3 cheaper, but with
  security groups, IPv4 billing and metered bandwidth. Not worth it here.
- S3+CloudFront hybrid was evaluated and **rejected for Pattern 1**: `/api/manifest`,
  `/api/rescan` and on-demand thumbnails assume a local filesystem; moving the library
  to S3 means rewriting the server (boto3, presigned URLs, cache invalidation) —
  violating the zero-dependency, single-file philosophy.

### Services
| Service | Role | Cost |
|---|---|---|
| Lightsail instance (2 GB RAM / 60 GB SSD / 3 TB transfer, Ubuntu 24.04) | Runs everything | ~$20/mo flat |
| Lightsail static IP | Stable address (free while attached) | $0 |
| Caddy (apt repo) | Reverse proxy :443 → :8765, automatic Let's Encrypt HTTPS | $0 |
| systemd unit | Auto-restart + boot autostart for `serve.py` | $0 |
| Lightsail weekly snapshots | Backup | included/cheap |
| ffmpeg (apt) | Replaces macOS `qlmanage` for thumbnails on Linux | $0 |

### Deployment outline (13 steps)
1. Create Lightsail instance — 2 GB bundle, us-east-1, Ubuntu 24.04.
2. Reserve & attach a Lightsail static IP.
3. Networking tab: allow TCP 80, 443, 8765 (SSH 22 pre-opened).
4. SSH in; `sudo apt update && sudo apt install -y ffmpeg rsync caddy`.
5. `rsync -avz app/ user@IP:/srv/ocw/` (server, web, catalog, scripts, docs).
6. `rsync -avz --progress library/ user@IP:/srv/ocw/library/` (7.1 GB, resumable).
   Also ship pre-generated `data/thumbs/` (~33 MB) so Linux never needs qlmanage.
7. Smoke test: `python3 server/serve.py --port 8765`; curl `/api/catalog`,
   `/api/manifest`; test a Range seek in a browser.
8. `/etc/systemd/system/ocw.service` → `ExecStart=/usr/bin/python3 /srv/ocw/server/serve.py --host 127.0.0.1 --port 8765`, `Restart=always`.
9. `sudo systemctl enable --now ocw`; reboot to verify.
10. Caddyfile: `yourdomain.com { reverse_proxy 127.0.0.1:8765 }`.
11. Domain A-record → static IP (Lightsail DNS or Route 53); Caddy auto-issues TLS.
12. Verify HTTPS video seeking + thumbnails; `journalctl -u ocw`.
13. Enable weekly snapshots + a $25 billing alarm.

### Required code changes (same 3 for both patterns)
1. **`server/thumbs.py`** — `qlmanage` is macOS-only. Either swap to
   `ffmpeg -ss 5 -frames:v 1 -vf scale=480:-1` (also fixes BACKLOG item "thumbs from
   a few seconds in, not the red slate at t=0") or pre-generate thumbs on the Mac and
   ship `data/thumbs/`.
2. **`POST /api/rescan` is unauthenticated** — disable or token-guard it once public.
3. **Binding/host** — run with `--host 127.0.0.1` behind Caddy (Pattern 1) so TLS and
   access logs live in the proxy.

### Known limitations (accepted for Pattern 1)
- No HA — reboot = brief downtime; snapshot restore is manual.
- No CDN — all viewers hit one region (fine personally, slow globally at scale).
- Progress stays in localStorage — no cross-device sync.
- 60 GB SSD ceiling; rescan/thumbnail bursts share CPU with serving.
- ThreadingHTTPServer is fine for a handful of users; nginx would be the robust path.

---

## Pattern 2 — Proper Cloud (serverless, portfolio-grade)

### Core verdict from research
**No VPC, no ECS, no ALB, no RDS.** Fargate+ALB would add ~$16–22/mo ALB + ~$32/mo NAT
for an API that mostly reads static data. The clean split is:

- **Reads (catalog, manifest, media, thumbs, web app)** → static files on S3 behind
  CloudFront. Zero compute. S3 serves HTTP Range natively → video seeking works with
  no code changes to delivery.
- **Writes (progress sync)** → the *only* thing that needs compute:
  API Gateway (HTTP API v2) → Lambda → DynamoDB, guarded by a Cognito authorizer.

### Components
| Layer | Service | Notes |
|---|---|---|
| DNS + TLS | Route 53 + ACM | Free certs, HTTP→HTTPS redirect |
| Web app | S3 `web-dist` + CloudFront (OAC) | Hash routing → no rewrite rules needed; buckets private via Origin Access Control |
| Media | S3 `library` + CloudFront (OAC) | 7.1 GB mp4 progressive streaming; **direct mp4 beats HLS at this scale** (browsers range-request; CloudFront caches ranges; zero transcoding cost) |
| Data | catalog.json + manifest.json as **build artifacts in S3** | 12 topics/61 resources change at build time — a DB adds cost, not value |
| Thumbs | Pre-generated at build time (ffmpeg in CI or local script) → S3 `thumbs/` | Lambda+ffmpeg for 234 static videos is over-engineering |
| Auth | Cognito User Pool (free ≤50K MAU) | Optional-anonymous: app stays usable signed-out |
| Progress API | API Gateway HTTP API + Lambda (`PUT/GET /progress`) + Cognito authorizer | ~$0.15/mo at 100 users/day |
| Progress store | DynamoDB `progress` table (on-demand) | Frontend syncs localStorage → DynamoDB on login, merge-on-conflict by timestamp |
| IaC | **AWS CDK (TypeScript)** | Same language as the vanilla-JS frontend; first-class S3-deploy + invalidation constructs. Terraform adds HCL context-switching for no gain at this size |
| CI/CD | GitHub Actions → CDK synth/deploy via **OIDC** (no static keys); sync web+catalog+thumbs to S3 + CloudFront invalidation | dev/prod via CDK context `stage` |
| Guardrails | CloudWatch alarms (5xx, Lambda errors), $10 billing budget, DynamoDB PITR, S3 versioning on library, lifecycle → Standard-IA for cold videos | ~$1/mo |

### Frontend fixes needed for Pattern 2
- `/api/*` calls → point at the API Gateway base (or keep a tiny CloudFront function).
- `/media/` + `/thumb/` → CloudFront distribution URLs (api.js URL builders already
  centralize this — one file to change).
- Cache headers: serve media with `Cache-Control: public, max-age=31536000, immutable`
  from S3 (paths are versioned) — fixes the `no-store` problem without touching serve.py.

### Cost (~100 users/day, ~3,000 sessions, 150–300 GB egress)
| Item | Est./mo |
|---|---|
| CloudFront egress (1 TB free tier; ~200 GB after) | $0–15 |
| S3 storage (7.6 GB × $0.023) | ~$0.20 |
| S3 + DynamoDB requests (free tiers cover most) | ~$0–1 |
| API GW + Lambda (~100K req) | ~$0.15 |
| Cognito, ACM, Route 53, CloudWatch | ~$1–3 |
| **Total** | **≈ $1–20/mo** |

Optional one-time stretch: MediaConvert → fMP4 HLS (1080p/720p/480p) ≈ $100–200 one-off
— only as a portfolio talking point (adaptive bitrate + hls.js), not needed at this traffic.

### Phased roadmap
1. **Static + media on AWS** (~$0): CDK stack; S3 buckets (OAC), 2 CloudFront
   distributions, ACM, Route 53. Upload web/ + library + catalog + manifest + thumbs.
2. **Data & CI/CD**: GitHub Actions → CDK deploy (OIDC); automatic invalidation;
   dev/prod stacks.
3. **Accounts & sync**: Cognito + DynamoDB + HTTP API/Lambda; localStorage ↔ DynamoDB
   merge-on-login. *This is what upgrades the project from "site" to "app".*
4. **Observability & guardrails**: alarms, budget, PITR, versioning, Standard-IA lifecycle.
5. **Stretch — HLS**: MediaConvert pipeline on new uploads; hls.js with mp4 fallback.

---

## Recommendation

**Do Pattern 1 first, then evolve into Pattern 2** — they are not mutually exclusive:

1. Pattern 1 gets you online this week for ~$20/mo flat with 3 tiny code changes and
   zero AWS learning curve. Your Mac workflow (rsync → systemd → done) maps 1:1.
2. Pattern 2's Phase 1 can reuse everything from step 1: the same `library/` content,
   the same build-time thumbnails, the same manifest. Migrating Lightsail → S3+CloudFront
   is an *upload*, not a rewrite — because the research confirmed the app is already
   CDN-friendly (origin-relative URLs, hash routing, Range-correct media).
3. Pattern 2 Phase 3 (Cognito + DynamoDB progress sync) solves the project's one real
   limitation (localStorage-only progress) and adds the portfolio-worthy DevOps surface:
   IaC, OIDC CI/CD, serverless auth, CDN cost engineering.

If you only ever want one: **Pattern 1**. If you want the AWS story: **Pattern 1 → Pattern 2**.

Diagrams: `docs/diagrams/pattern-1-lightsail.svg`, `docs/diagrams/pattern-2-serverless.svg`
(open in any browser; or `docs/diagrams/index.html` for both side by side).