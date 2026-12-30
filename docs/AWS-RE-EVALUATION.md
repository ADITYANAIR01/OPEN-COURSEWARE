# AWS Architecture Re-evaluation — Pattern 2 (Dec 30, 2026)

You chose **Pattern 2 ("Proper Cloud")**. Before building it, every architectural decision
was re-evaluated from scratch: three parallel research agents (NVIDIA Nemotron Super VL ×2,
NVIDIA Qwen4 35B-A3B) re-verified all pricing and capabilities against live AWS pages on
Dec 30, 2026, and the two headline corrections (Lightsail $12/mo, Cognito 10K MAU) were
independently spot-checked against the official AWS pricing pages.

**Bottom line: the serverless architecture stands — every alternative was rejected with
verified numbers — but the cost story is better than documented (≈ $1/mo, not $1–20) and
four facts in the original doc were wrong or stale.** This document is the authoritative
revision; `AWS-ARCHITECTURE.md` has been patched to match.

---

## 1. Verdict summary

| # | Decision | Original doc | Re-evaluation verdict |
|---|---|---|---|
| 1 | Platform: hand-rolled serverless | S3+CloudFront+Lambda+DynamoDB+Cognito | **KEEP** — all alternatives rejected with numbers (§3.1) |
| 2 | Read path: 2 CloudFront distributions | web-dist + media dist | **KEEP** — no per-distribution fee under pay-as-you-go; 1-dist documented as simpler alternative (§3.2) |
| 3 | Media delivery | direct progressive MP4, HLS deferred | **KEEP** — CloudFront caches Range/206 responses per-range at the edge (§3.2) |
| 4 | Private buckets | OAC | **KEEP + add the bucket-policy recipe** — OAC alone does not lock the bucket (§3.2) |
| 5 | S3 Standard-IA lifecycle for cold videos | planned (Phase 4) | **REVERSE — drop it.** Net-negative at 7.1 GB; 128 KB min-object charge penalizes the thumbnail fleet (§3.2) |
| 6 | Write path: API GW HTTP API vs Function URLs | API GW | **KEEP API GW** — Function URLs have **no JWT authorizer** (only `AWS_IAM`/`NONE`); switching = hand-rolled JWKS validation to save ~$1.50/yr (§3.3) |
| 7 | Auth | Cognito "free ≤50K MAU" | **KEEP Cognito, fix the number: 10K MAU free** (non-expiring, Lite/Essentials tiers; Identity Pools free). Clerk = the only credible future swap (UI polish) (§3.3) |
| 8 | Compute | Lambda | **KEEP** — arm64 default (20% cheaper, moot at $0); no provisioned concurrency (~$11/mo per GB always-on = 70× the workload); SnapStart unsupported for Node.js (§3.3) |
| 9 | State | DynamoDB on-demand | **KEEP** — dedicated `progress` table (PK `userId`, SK `resourceId`); per-entry LWW merge + server-time tiebreak + tombstones + 10 KB cap; PITR keep (~$0.002/mo) (§3.3) |
| 10 | IaC | CDK TypeScript | **KEEP, fix the rationale** — not "same language as the frontend" (it's vanilla JS); CDK wins on S3-deployment + invalidation + OAC constructs and the TS toolchain. SAM = documented simpler alternative (§3.4) |
| 11 | CI/CD | GitHub Actions + OIDC | **KEEP** — free for public repos; CodePipeline rejected ($1/mo + CodeBuild) (§3.4) |
| 12 | Guardrails | $10 budget + alarms | **UPDATE** — $25 budget with 50/80/100% alerts (free) + Cost Anomaly Detection (free) + Lambda reserved-concurrency cap (hard cost ceiling) + stage throttling + in-Lambda validation; WAF skip; **never enable API Portal** ($40/mo minimum trap) (§3.4) |
| 13 | Phasing | 5 phases | **KEEP + tweak** — extract the merge-on-conflict logic as a pure, unit-tested TS function during Phase 1/2 so Phase 3 becomes wiring, not design (§3.5) |
| 14 | CloudFront flat-rate plans | not considered | **AVOID** — the $0 Free plan gives 100 GB *per distribution* (200 GB for your two); at 300 GB/mo you'd be forced onto the $15 Pro plan. Pay-as-you-go + the perpetual 1 TB always-free tier is cheaper (§3.6) |
| 15 | Total cost claim | "≈ $1–20/mo" | **CORRECT → ≈ $1/mo.** Egress is $0 at 300 GB/mo (perpetual 1 TB always-free). $20+ happens only if egress bypasses CloudFront or traffic exceeds 1 TB/mo (§2) |

Plus one correction outside Pattern 2: **Lightsail's 2 GB bundle is $12/mo flat, not ~$20**
(verified on the official pricing page) — which widens the Pattern 1 vs Pattern 2 gap and
makes your Pattern 2 choice even stronger on cost.

---

## 2. The corrected cost model

### What a Dec-2026 AWS account actually gets

- **New accounts (created after Jul 15, 2025)** no longer get the legacy 12-month Free Tier.
  Instead: **$100 credit at sign-up + up to $100 more** via onboarding activities; credits
  **expire 12 months** after account creation. Free plan = 6 months, account closes if you
  don't upgrade. (Your account has **$120+ in credits**.)
- **Always-free allowances apply to every account, every month, forever, on both plans** —
  these never expire and never touch credits:

| Service | Always-free (per month) |
|---|---|
| **CloudFront** | **1 TB data transfer out + 10M HTTP(S) requests** (+ 2M CloudFront Function invocations) |
| Lambda | 1M requests + 400,000 GB-seconds |
| DynamoDB | 25 GB storage (25 WCU/25 RCU free applies to *provisioned* capacity only) |
| Cognito | 10,000 MAU (Lite/Essentials tiers); Identity Pools free |
| CloudWatch | 10 standard alarms, 5 GB log ingestion, 1M API requests |
| Route 53 | Alias queries to CloudFront free (hosted zone $0.50/mo) |
| S3 | **None** (no standing free tier) |

### Pattern 2 monthly cost at your traffic (100 users/day, 300 GB egress, ~100K API calls)

| Component | Months 1–12 (credits active) | After credits expire |
|---|---|---|
| CloudFront egress (300 GB) | **$0** — under the 1 TB always-free | **$0** — always-free, unaffected by credits |
| CloudFront requests (<1M) | **$0** — under 10M always-free | **$0** |
| S3 storage (~8 GB Standard) | ~$0.18 | ~$0.18 |
| S3 requests (cache-miss origin fetches) | ~$0.02 | ~$0.02 |
| API Gateway HTTP API (~100K calls) | **$0** — 1M/mo free for 12 mo | ~$0.10 ($1.00/M after) |
| Lambda (~100K invocations, arm64) | **$0** — always-free tier | **$0** |
| DynamoDB on-demand + PITR | ~$0.02 | ~$0.02 |
| Cognito (~100–500 MAU) | **$0** — under 10K always-free | **$0** |
| Route 53 hosted zone | $0.50 | $0.50 |
| ACM cert, CloudWatch (3 alarms, logs), invalidations | $0 | $0 |
| **Total** | **≈ $0.70–0.90/mo** | **≈ $0.80–1.20/mo** |

**The honest headline: ≈ $1/mo, in both scenarios.** The original "$1–20/mo" range assumed
~200 GB of billable egress; in reality the perpetual 1 TB free tier covers your entire
target traffic. A $20+ bill requires either egress *bypassing* CloudFront (direct S3-website
or ALB at $0.09/GB) or going viral past 1 TB/mo ($0.085/GB beyond).

### Your credits make this effectively free

- Pattern 2 at ≈$1/mo consumes **~$12 of your $120+ over 12 months** — the rest lapses at
  credit expiry, but the out-of-pocket cost after that is still ~$1/mo.
- **Viral-month buffer:** a blowout month at 1.5 TB egress (~$42 overage) is fully
  credit-covered.
- For contrast, Pattern 1 (Lightsail) at $12/mo would burn the same credits in **10 months**.
- **Conclusion: cost is a non-factor for Pattern 2's lifetime.** Choose purely on ops burden
  vs. portfolio value — where Pattern 2 (IaC, OIDC CI/CD, serverless auth, CDN cost
  engineering) is exactly what you said you wanted.

### When Pattern 2 would cost more than Pattern 1

Only past ~1 TB/mo of CloudFront egress (or if you route media outside CloudFront). At that
point Lightsail's bundled 3 TB wins on flat-rate simplicity. Not your current problem.

---

## 3. Decision-by-decision re-evaluation

### 3.1 Platform: is hand-rolled serverless still right? (every alternative, with numbers)

| Alternative | Verified Dec-2026 cost at your traffic | Verdict |
|---|---|---|
| **AWS Amplify Hosting** | $0.15/GB served pay-as-you-go = **$45/mo** at 300 GB; flat Basic $0 stops *serving* at 100 GB; Pro $20/mo. Still needs Cognito+DynamoDB+Lambda for the write path, and loses the CDK/OIDC portfolio surface | **REJECT** |
| **App Runner** | ~$25–45/mo; media egress at EC2 rates unless you add S3+CloudFront anyway. **Closed to new customers as of Apr 30, 2026** (successor: ECS Express Mode) — off the table entirely for a project started now | **REJECT** |
| **ECS on Fargate + ALB** | Idle ALB alone ≈ $16.43/mo + public IPv4 $2.92/mo + NAT Gateway $32.85/mo idle (private-subnet tasks need it) ≈ **$50+/mo floor** before compute | **REJECT** (confirms original) |
| **EC2 / Lightsail** | Lightsail 2 GB = **$12/mo flat** (3 TB included). EC2 t4g.small ≈ $12.26 + $2.92 IPv4 + $4.80 EBS ≈ **$20/mo** before egress | Pattern 1 remains the "online this week" fallback; **Lightsail price corrected $20 → $12** |
| **Elastic Beanstalk** | Provisions EC2+ALB by default — inherits the ~$50/mo floor, dated abstraction | **REJECT** |
| **Hand-rolled serverless (chosen)** | **≈ $1/mo**, scales to zero, no VPC/NAT/ALB, maximum DevOps portfolio surface | **KEEP** |

### 3.2 Read path

- **Two distributions vs one:** CloudFront has **no per-distribution fee** under
  pay-as-you-go, so cost is identical. Keep two (web-dist + media) for independent cache
  semantics — HTML short-TTL/stale-while-revalidate vs media `max-age=31536000, immutable` —
  and independent invalidation pipelines. One distribution with path-based cache behaviors
  is an equally valid, simpler alternative (documented, not required).
- **Price class:** keep `PriceClass_All`. At 300 GB/mo, even if half the traffic came from
  $0.120 regions, PriceClass_100 saves ≤ ~$5/mo while adding 100–300 ms for those viewers.
  Revisit only if CloudFront geo metrics show >20–30% bytes from high-cost regions.
- **Direct MP4 vs HLS:** keep direct MP4. Verified: CloudFront edges cache each requested
  byte range (206 responses), S3 supports Range GET natively, max cacheable object is 50 GB
  (far above any lecture file), and the library is 300k/360p archive quality where ABR adds
  no perceptible value. MediaConvert/fMP4/hls.js stays a stretch-phase talking point.
- **OAC:** keep — and **add the enforcement recipe the original doc omitted**: OAC alone
  doesn't privatize the bucket. You need (a) S3 Block Public Access ON and (b) a bucket
  policy with principal `cloudfront.amazonaws.com` conditioned on
  `AWS:SourceArn = <distribution ARN>`. OAI is legacy (no opt-in regions, no SSE-KMS);
  some 2026 sources report new distributions support OAC only.
- **S3 storage class:** keep **Standard** (~$0.17/mo for 7.1 GB) and **drop the Standard-IA
  lifecycle plan**. IA saves ~$0.08/mo but adds $0.01/GB retrieval charges, a 30-day minimum
  duration, and a **128 KB minimum billable object size** — your ~234 small thumbnails would
  be billed as if each were 128 KB, potentially costing *more*. Re-evaluate only at multi-TB.
- **Implementation gaps found (must handle in the build):**
  1. `/api/*` calls hitting the S3 web distribution will 404 → add a **path-based cache
     behavior routing `/api/*` to the API Gateway origin** (or serve the API on an
     `api.yourdomain.com` subdomain). The frontend's `api.js` URL builders centralize this.
  2. OAC uses S3 **REST** origins — the S3 website-endpoint ErrorDocument fallback is
     unavailable. Your **hash routing already sidesteps this** (every request is `/`); if
     you ever move to path routing, add a CloudFront Function 403/404→index.html rewrite
     (first 2M invocations/mo free).
  3. Invalidations: first 1,000 paths/mo free, then $0.005/path — fine for a few deploys/mo;
     prefer immutable cache headers over invalidation where possible.

### 3.3 Write path & auth

- **API GW HTTP API vs Function URLs — KEEP API GW.** The obvious "simpler/cheaper" move
  (Function URLs are free) collapses on verification: Function URL auth types are **only
  `AWS_IAM` and `NONE`** — there is **no native JWT/Cognito authorizer** (official Lambda
  docs, fetched Dec 30, 2026). Replacing API GW would mean hand-rolling JWKS validation
  inside Lambda (`aws-jwt-verify`) — *more* code and a *worse* security surface than a
  declarative authorizer — to save ~$0.10/mo (~$1.50/yr), while losing stages, route
  throttling, access logs, and native custom domains. Note what you don't lose either: HTTP
  APIs also lack request validation, usage plans, caching, and direct WAF attachment (all
  REST-only) — validation lives in Lambda regardless.
- **Auth — KEEP Cognito, fix the number.** Free tier is **10,000 MAU/mo** (not 50K — that
  figure survives only for pools created ≤ Nov 22, 2024), non-expiring, on Lite/Essentials
  tiers; Essentials is the default for new pools (passkeys = nice demo); **Identity Pools
  are entirely free**. Your ~100–500 signed-in MAU sits far below the cliff; the risk
  register tracks the $0.015/MAU above 10K. User Pools have no native anonymous sign-in —
  the **merge-on-login** design (signed-out = localStorage-only, consistent with the
  README's "no login" principle) is the correct pattern and stays. Clerk (50K MRU free since
  Feb 2026) is the only credible future swap — the HTTP API JWT authorizer accepts any OIDC
  issuer, so switching later is cheap. A custom JWT signer is a **bad idea** (you'd own key
  rotation, revocation, MFA, breach screening — a portfolio red flag).
- **Compute — KEEP Lambda.** 100K req/mo at 256 MB × 200 ms = 5,000 GB-s → inside the
  always-free 1M req + 400K GB-s → **$0.00**. Use **arm64** (20% cheaper per GB-s; free
  money even at $0). **No provisioned concurrency** (1 GB kept warm 24/7 ≈ $11/mo = 70× the
  entire workload). **SnapStart: unsupported for Node.js** (Java free; Python 3.12+/.NET 8
  charged) — irrelevant at this traffic. Realistic request volume is ~5–35K/mo (the 100K
  planning ceiling is ~3× conservative) → write path ≈ **$0.05/mo realistic, $0.12–0.17/mo
  at the ceiling** — the doc's "$0.15/mo" checks out.
- **State — KEEP DynamoDB on-demand**, dedicated `progress` table (PK `userId`,
  SK `resourceId`) — one entity, one access pattern; single-table design pays off only with
  multiple entities. **Per-resource items** (not one blob per user) make merge-on-conflict
  concurrency-safe for free (no read-modify-write races). Refined merge spec to implement:
  per-entry last-write-wins, **server receive-time as tiebreak** for clock skew (±5 s
  window), tombstones for deletions, ~10 KB payload cap, no transactions needed. Pricing
  verified: $0.625/M WRU, $0.125/M RCU (half the historical rates), storage $0.25/GB-mo →
  **~$0.0003/mo**. Free-tier nuance the doc missed: 25 GB storage is free in any mode, but
  the 25 WCU/25 RCU allowance applies to *provisioned* capacity only — on-demand requests
  are billed (immaterial here). **PITR keep** ($0.20/GB-mo → ~$0.002/mo for a tiny table).
  Aurora Serverless v2 ≈ $43.80/mo floor — rejected, correctly.
- **Phasing — KEEP Phase 3 deferral, with one tweak.** Phases 1–2 are genuinely standalone
  (the SPA works fully on localStorage) and Phase 3 *is* the portfolio differentiator
  ("site" → "app"). Tweak: **extract the merge-on-conflict logic as a pure, unit-tested
  TypeScript function during Phase 1/2** — it needs no AWS, and turns Phase 3 into wiring.

### 3.4 IaC, CI/CD, guardrails

- **IaC — KEEP CDK (TypeScript), fix the rationale.** The original "same language as the
  vanilla-JS frontend" is wrong (the frontend is vanilla JS, not TS). The real rationale:
  CDK constructs for S3 deployment + CloudFront invalidation + OAC, a real `cdk diff`
  review workflow, and the TypeScript toolchain on the résumé. **SAM** is the documented
  simpler alternative (YAML, Lambda-centric — a natural fit for "one Lambda + API GW +
  DynamoDB", with `sam local` testing) but weaker for the S3/CloudFront half. Terraform/
  OpenTofu rejected (state management is pure overhead for one account, AWS-only). Raw
  CloudFormation rejected (verbose; CDK compiles to it anyway).
- **CI/CD — KEEP GitHub Actions + OIDC.** Free for public repos (unlimited minutes);
  private repos get ~2,000 Linux min/mo on the free plan — either way $0 at a few deploys
  per month. OIDC = no static keys. Pipeline: `cdk diff`/`cdk deploy` (dev/prod via
  `stage` context) → `aws s3 sync` web/catalog/thumbs → CloudFront invalidation.
  CodePipeline rejected ($1/mo per pipeline + CodeBuild + console maintenance, no benefit).
- **Guardrails — updated minimum set (all ≈$0):**
  - AWS Budget at **$25** with alerts at 50/80/100% (alert-only budgets are **free**;
    action-enabled budgets cost extra — not needed) + **Cost Anomaly Detection (free)**.
  - CloudWatch alarms (3–4, within the **10 free** standard-resolution alarms): CloudFront
    5xx rate, Lambda errors, **S3 `GetRequests` spike** (cache-misconfiguration early
    warning), billing forecast.
  - **Lambda reserved-concurrency cap** = hard cost ceiling (worked worst case: 2 × 256 MB
    saturated 24/7 ≈ $23/mo) + API GW **stage/route throttle** (built-in, free).
  - **In-Lambda request validation** (Zod/ajv): shape + ~10 KB size cap + timestamp sanity —
    HTTP API has no request validation of its own.
  - **CORS locked** to the CloudFront domain (never `*` alongside `Authorization`).
  - **Lambda IAM least privilege**: table-ARN-only DynamoDB actions; no VPC (saves NAT
    entirely).
  - **Cognito token lifecycle in the SPA**: access/ID tokens 1 h, refresh 30 d; on 401 →
    refresh once → retry → else fall back to signed-out localStorage mode; never log tokens.
  - **WAF: skip** ($1/Web ACL + $1/rule + $0.60/M requests) — stage throttling + reserved
    concurrency + the Cognito authorizer (rejects unauthenticated noise before Lambda runs)
    are sufficient for a personal project. WAF cannot attach directly to HTTP APIs anyway
    (CloudFront-in-front is the documented pattern) — not worth it here.
  - **Never enable API Gateway Portal/discovery** — opt-in, **$40/mo per Region minimum**.
    It is not a hidden fee on normal HTTP API usage; just don't turn it on.

### 3.5 The CloudFront flat-rate trap (new since the original doc)

CloudFront launched optional **flat-rate plans** (Nov 18, 2025): Free $0/mo = 100 GB + 1M
requests **per distribution** (max 3 plans/account), Pro $15/mo = 50 TB, no overages (but
sustained excess triggers performance adjustments). **Do not subscribe:** your two
distributions on the Free plan get 200 GB combined — a 300 GB month forces the $15 Pro
plan, while pay-as-you-go keeps you at **$0** under the perpetual 1 TB always-free tier.
(Pro becomes interesting only as a "one bill, WAF included" option if you ever add WAF +
Route 53 logging deliberately.)

### 3.6 Risk register (top 5 bill-spike risks + mitigations)

| # | Risk | Exposure | Mitigation |
|---|---|---|---|
| 1 | **Video goes viral** → egress > 1 TB/mo | $0.085/GB after free tier (~$42 per extra 500 GB) | $25 budget + 50/80/100% alerts; CloudWatch billing alarm; immutable long-TTL cache headers to maximize hit ratio; your $120 credits absorb ~1.4 TB of overage |
| 2 | **Cache misconfiguration** → origin-fetch storm / direct S3 egress | S3 GET $0.0004/1K; direct S3 egress $0.09/GB | Buckets private (OAC + SourceArn policy + Block Public Access); `Cache-Control: immutable` on versioned media; S3 `GetRequests` spike alarm |
| 3 | **Lambda retry/write loop** (buggy client sync storm) | $0.20/M req + DynamoDB writes | Reserved-concurrency cap (hard ceiling); client exponential backoff; Lambda error alarm |
| 4 | **Cognito MAU surprise** (bots/sign-up abuse) | $0.015/MAU above 10K (100K MAU ≈ $1,350/mo!) | Keep sign-in optional/anonymous; monitor the MAU metric; budget alarm; Lite tier |
| 5 | **CloudWatch log explosion** (verbose logging, API GW execution logging) | $0.50/GB after 5 GB free | Minimal Lambda log level; 3–7 day retention; API GW execution logging only while debugging; log-usage alarm |

Honorable mentions: forgotten CloudWatch dashboards (~$3/mo each), egress bypassing
CloudFront (impossible if buckets are private via OAC).

---

## 4. What changed vs. the original Pattern 2 doc

1. **Cost headline:** "≈ $1–20/mo" → **"≈ $1/mo"** (egress free under the perpetual 1 TB
   CloudFront tier; $20+ only on viral traffic or CloudFront bypass).
2. **Cognito:** "free ≤50K MAU" → **"free ≤10K MAU/mo, non-expiring (Lite/Essentials);
   Identity Pools free"**; merge-on-login confirmed as the correct anonymous UX pattern.
3. **S3 Standard-IA lifecycle: dropped** (net-negative at 7.1 GB; small-object surcharge).
4. **Lightsail: $12/mo** (was "~$20") — Pattern 1 comparison corrected.
5. **CDK rationale fixed** (constructs + TS toolchain, not "same language as frontend");
   SAM documented as the simpler alternative.
6. **New build notes:** `/api/*` path-based routing to the API GW origin; OAC bucket-policy
   recipe (SourceArn + Block Public Access); Function URLs evaluated & rejected (no JWT
   authorizer); flat-rate plans to avoid; API Portal trap ($40/mo); arm64 default; no
   provisioned concurrency; merge-spec refinements (per-entry LWW, server-time tiebreak,
   tombstones, 10 KB cap); reserved-concurrency cost ceiling; in-Lambda Zod validation;
   CORS lock; $25 budget + anomaly detection; S3 GetRequests alarm; Phase 3 tweak (pure
   TS merge function in Phase 1/2).
7. **DynamoDB free-tier wording sharpened** (25 GB storage free any mode; WCU/RCU free is
   provisioned-only; on-demand billed at $0.625/M WRU, $0.125/M RCU — <$0.001/mo here).
8. **Risk register added** (§3.6).

## 5. Method & sources

Three parallel research subagents (NVIDIA-2 Nemotron Super VL 120B, NVIDIA Nemotron Super
VL 120B, NVIDIA-2 Qwen4 35B-A3B), all pricing/capability claims verified against live pages
fetched Dec 30, 2026. Primary sources: AWS CloudFront pay-as-you-go pricing page + Price
List API (offer published 2026-12-18), AWS S3/Lambda/DynamoDB/Cognito/API GW/Route 53/
CloudWatch/Budgets pricing pages, AWS Free Tier FAQs + Billing docs (Jul 15, 2025 change),
Lambda Function-URL auth docs, CloudFront Range-GETs + OAC + flat-rate-plan docs, AWS
News Blog (free-tier update, Nov 18 2025 flat-rate launch), Lightsail pricing page
(independently re-fetched for this doc), GitHub Actions billing docs. Headline corrections
(Lightsail $12/mo, Cognito 10K MAU) were additionally spot-checked directly against the
official AWS pricing pages by the main session.