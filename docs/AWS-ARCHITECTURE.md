# AWS Architecture — OpenCourseware Hub

> **⚠️ Re-evaluated Dec 30, 2026 — Pattern 2 chosen as the deployment target.**
> Every decision was re-verified against live Dec-2026 AWS pricing. Corrections applied
> below: Pattern 2 costs **≈ $1/mo** (not $1–20 — egress is free under CloudFront's
> perpetual 1 TB always-free tier), Lightsail is **$12/mo** (not ~$20), Cognito free tier
> is **10K MAU** (not 50K), the Standard-IA lifecycle was **dropped**, Function URLs were
> evaluated & rejected (no JWT authorizer), and a risk register was added. Full reasoning:
> **`docs/AWS-RE-EVALUATION.md`**.

Two deployment patterns for putting the hub on AWS, researched with verified Dec-2026
pricing (us-east-1). Both are fully functional; they differ in operational shape.

| | **Pattern 1 — "One Box"** | **Pattern 2 — "Proper Cloud"** |
|---|---|---|
| Shape | Single Lightsail instance, everything local | Fully serverless: S3 + CloudFront + Lambda |
| Monthly cost | **$12 flat** (3 TB transfer included) | **≈ $1/mo** metered (egress free ≤ 1 TB/mo) |
| Complication | Near-zero — runs like your Mac | Mildly complicated — IaC, CI/CD, auth |
| Changes to code | 3 small fixes | Same 3 fixes + S3/manifest build pipeline + optional sync |
| Best for | Personal use, fastest path online | Portfolio / scalability / cross-device sync |

---

## Pattern 1 — Simple & Cheap ("One Box", Lightsail)

### Why Lightsail over EC2
- Video streaming makes **per-GB egress the real cost**. EC2 charges $0.09/GB over
  100 GB (300 GB/mo of viewing ≈ $27 extra) + ~$2.92/mo IPv4 fee. Lightsail's 2 GB
  bundle includes **3 TB transfer** → effectively $0 egress at personal scale.
- Lightsail 2 GB = **$12/mo flat** (verified on the official pricing page, Dec 2026).
  EC2 t4g.small ≈ $12.26 + $2.92 IPv4 + $4.80 EBS ≈ **$20/mo before egress** — now
  *more expensive* than Lightsail, with security groups and metered bandwidth on top.
- S3+CloudFront hybrid was evaluated and **rejected for Pattern 1**: `/api/manifest`,
  `/api/rescan` and on-demand thumbnails assume a local filesystem; moving the library
  to S3 means rewriting the server (boto3, presigned URLs, cache invalidation) —
  violating the zero-dependency, single-file philosophy.

### Services
| Service | Role | Cost |
|---|---|---|
| Lightsail instance (2 GB RAM / 60 GB SSD / 3 TB transfer, Ubuntu 24.04) | Runs everything | $12/mo flat |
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

## Pattern 2 — Proper Cloud (serverless, portfolio-grade) ← CHOSEN

### Core verdict from research (re-verified Dec 30, 2026 — see AWS-RE-EVALUATION.md)
**No VPC, no ECS, no ALB, no RDS.** Fargate+ALB would add ~$16.43/mo ALB + ~$32.85/mo NAT
(≈ $50+/mo floor) for an API that mostly reads static data. **Amplify** ($20–45/mo at
300 GB served; weaker portfolio surface) and **App Runner** (~$25–45/mo and *closed to new
customers since Apr 30, 2026*) were evaluated and rejected. The clean split is:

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
| Media | S3 `library` + CloudFront (OAC) | 7.1 GB mp4 progressive streaming; **direct mp4 beats HLS at this scale** (CloudFront caches Range/206 responses per-range at the edge; zero transcoding cost). Enforce privacy with Block Public Access + an `AWS:SourceArn`-conditioned bucket policy — OAC alone doesn't lock the bucket |
| Data | catalog.json + manifest.json as **build artifacts in S3** | 12 topics/61 resources change at build time — a DB adds cost, not value |
| Thumbs | Pre-generated at build time (ffmpeg in CI or local script) → S3 `thumbs/` | Lambda+ffmpeg for 234 static videos is over-engineering |
| Auth | Cognito User Pool (free ≤**10K MAU/mo**, non-expiring, Lite/Essentials tiers; Identity Pools free) | Optional-anonymous: app stays usable signed-out; merge-on-login (no native anonymous sign-in in User Pools) |
| Progress API | API Gateway HTTP API + Lambda **arm64** (`PUT/GET /progress`) + Cognito JWT authorizer | ~$0.10–0.15/mo at the 100K-req planning ceiling (~$0.05 realistic). **Function URLs rejected**: no JWT authorizer (only `AWS_IAM`/`NONE`) — hand-rolled JWKS validation would save ~$1.50/yr and lose stages/throttling/logs |
| Progress store | DynamoDB `progress` table (on-demand; PK `userId`, SK `resourceId`) | Per-resource items; merge = per-entry last-write-wins + server-time tiebreak (±5 s) + tombstones + ~10 KB cap. On-demand: $0.625/M WRU, $0.125/M RCU → <$0.001/mo here; 25 GB storage free (the 25 WCU/RCU free allowance is provisioned-only) |
| IaC | **AWS CDK (TypeScript)** | First-class S3-deploy + CloudFront-invalidation + OAC constructs; `cdk diff` review workflow; TS toolchain. (SAM is the simpler alternative for the one-Lambda write path; Terraform adds state management for no gain at this size) |
| CI/CD | GitHub Actions → CDK synth/deploy via **OIDC** (no static keys); sync web+catalog+thumbs to S3 + CloudFront invalidation | dev/prod via CDK context `stage` |
| Guardrails | CloudWatch alarms (5xx, Lambda errors, S3 `GetRequests` spike — within the 10 free), $25 budget + Cost Anomaly Detection (free), DynamoDB PITR (~$0.002/mo), S3 versioning, Lambda reserved-concurrency cap (hard cost ceiling), API GW stage throttle, in-Lambda Zod validation (~10 KB cap), CORS locked to the CF domain. **Standard-IA lifecycle dropped** (net-negative at 7.1 GB). WAF skipped; never enable API Portal ($40/mo min) | ~$0 |

### Frontend fixes needed for Pattern 2
- `/api/*` calls → point at the API Gateway base. If the API is served through the web
  distribution, add a **path-based cache behavior routing `/api/*` → API GW origin** (S3
  will 404 otherwise); or use an `api.` subdomain. The `api.js` URL builders centralize this.
  (OAC uses S3 REST origins — no ErrorDocument fallback; the hash router already sidesteps
  this. If path routing is ever added, a CloudFront Function 403/404→index.html rewrite is
  the fix — first 2M invocations/mo free.)
- `/media/` + `/thumb/` → CloudFront distribution URLs (api.js URL builders already
  centralize this — one file to change).
- Cache headers: serve media with `Cache-Control: public, max-age=31536000, immutable`
  from S3 (paths are versioned) — fixes the `no-store` problem without touching serve.py.

### Cost (~100 users/day, ~3,000 sessions, 300 GB egress) — corrected Dec 30, 2026
| Item | Est./mo |
|---|---|
| CloudFront egress (300 GB — under the **perpetual 1 TB always-free tier**) | **$0** |
| CloudFront requests (<1M — under the 10M always-free tier) | $0 |
| S3 storage (~8 GB × $0.023) | ~$0.20 |
| S3 + DynamoDB requests (on-demand $0.625/M WRU, $0.125/M RCU; 25 GB storage free) | ~$0.02 |
| API GW + Lambda (~100K req — Lambda inside the always-free tier; API GW 1M free for 12 mo) | ~$0–0.15 |
| Cognito (~100–500 MAU — under 10K always-free), ACM, CloudWatch (≤10 alarms free) | $0 |
| Route 53 hosted zone (alias queries to CloudFront free) | $0.50 |
| **Total** | **≈ $1/mo** — and ≈ $1/mo *after credits expire too* (always-free is perpetual) |

> $20+ bills only happen if egress **bypasses CloudFront** (direct S3/ALB at $0.09/GB) or
> traffic exceeds 1 TB/mo ($0.085/GB beyond). **Avoid the new CloudFront flat-rate Free
> plan** (Nov 2025): 100 GB *per distribution* = 200 GB for your two → a 300 GB month
> forces the $15 Pro plan, while pay-as-you-go stays at $0.

Optional one-time stretch: MediaConvert → fMP4 HLS (1080p/720p/480p) ≈ $100–200 one-off
— only as a portfolio talking point (adaptive bitrate + hls.js), not needed at this traffic.

### Phased roadmap
1. **Static + media on AWS** (~$0): CDK stack; S3 buckets (OAC), 2 CloudFront
   distributions, ACM, Route 53. Upload web/ + library + catalog + manifest + thumbs.
2. **Data & CI/CD**: GitHub Actions → CDK deploy (OIDC); automatic invalidation;
   dev/prod stacks.
3. **Accounts & sync**: Cognito + DynamoDB + HTTP API/Lambda; localStorage ↔ DynamoDB
   merge-on-login — extract the merge logic as a **pure, unit-tested TS function back in
   Phase 1/2** so Phase 3 becomes wiring, not design. *This is what upgrades the project
   from "site" to "app".*
4. **Observability & guardrails**: alarms (5xx, Lambda errors, S3 GetRequests spike), $25
   budget + anomaly detection, PITR, versioning, reserved-concurrency cap. (Standard-IA
   lifecycle **dropped** — net-negative at 7.1 GB; see re-evaluation §3.2.)
5. **Stretch — HLS**: MediaConvert pipeline on new uploads; hls.js with mp4 fallback.

---

## Recommendation

**Decision (Dec 30, 2026): Pattern 2 chosen directly.** The re-evaluation made the
"Pattern 1 first" detour unnecessary: at ≈$1/mo (credits-covered; $120+ on hand) the
serverless path is *cheaper* than Lightsail's $12/mo over any 12-month horizon (~$12 vs
~$144) **and** delivers the DevOps portfolio surface (CDK, OIDC CI/CD, serverless auth,
CDN cost engineering). The evolution path below remains valid if a quick staging box is
ever wanted.

Original guidance — **do Pattern 1 first, then evolve into Pattern 2** (not mutually
exclusive):

1. Pattern 1 gets you online this week for $12/mo flat with 3 tiny code changes and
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
Re-evaluation (Dec 30, 2026): **`docs/AWS-RE-EVALUATION.md`** — verdicts, corrected cost
model, risk register, sources.