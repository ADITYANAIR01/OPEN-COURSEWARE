#!/usr/bin/env bash
# Deploy static content to AWS Pattern 2 (S3 + CloudFront) and invalidate the CDN.
#
# Layout mirrored into S3 (matches web/assets/js/api.js URLs 1:1 — no rewrites):
#   web/                    → s3://$WEB_BUCKET/            (/, /assets/*)
#   catalog/catalog.json    → s3://$WEB_BUCKET/catalog.json
#   data/manifest.json      → s3://$WEB_BUCKET/manifest.json
#   data/thumbs/            → s3://$LIB_BUCKET/thumb/      (/thumb/<rel>.png keys)
#   library/                → s3://$LIB_BUCKET/media/      (/media/<rel> keys)
#
# Usage:
#   scripts/deploy-cloud.sh               # full: web + thumbs + library (7.1 GB, resumable)
#   scripts/deploy-cloud.sh --web-only    # web app + JSON artifacts only (fast iteration)
#   scripts/deploy-cloud.sh --no-invalidate
#
# Requires: aws cli credentials, python3, OcwcHubStack deployed (cd cdk).
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-us-east-1}"
WEB_BUCKET="${OCW_WEB_BUCKET:-adityanair-ocw-web}"
LIB_BUCKET="${OCW_LIB_BUCKET:-adityanair-ocw-library}"
DOMAIN="${OCW_DOMAIN:-opencourseware.adityanair.tech}"

WEB_ONLY=0; NO_INV=0
for a in "$@"; do
  case "$a" in
    --web-only) WEB_ONLY=1 ;;
    --no-invalidate) NO_INV=1 ;;
    *) echo "unknown flag: $a (use --web-only | --no-invalidate)"; exit 2 ;;
  esac
done

echo "→ regenerating manifest (library scan)…"
python3 server/scan.py > /dev/null
python3 - <<'EOF'
import json
d = json.load(open("data/manifest.json"))
print(f"  manifest: {d['fileCount']} files · {d['totalBytes']/2**30:.2f} GiB")
EOF

echo "→ syncing web app → s3://$WEB_BUCKET/ …"
aws s3 sync web/ "s3://$WEB_BUCKET/" --region "$REGION" --delete \
  --exclude ".DS_Store" \
  --cache-control "public, max-age=86400"

echo "→ uploading JSON artifacts (5-min edge cache; invalidated on deploy)…"
aws s3 cp catalog/catalog.json "s3://$WEB_BUCKET/catalog.json" --region "$REGION" \
  --content-type "application/json" --cache-control "public, max-age=300"
aws s3 cp data/manifest.json "s3://$WEB_BUCKET/manifest.json" --region "$REGION" \
  --content-type "application/json" --cache-control "public, max-age=300"
if [ -f data/captions.json ]; then
  aws s3 cp data/captions.json "s3://$WEB_BUCKET/captions.json" --region "$REGION" \
    --content-type "application/json" --cache-control "public, max-age=300"
else
  echo "  (no data/captions.json — skipping; run python3 server/scan.py where library/ exists)"
fi
if [ -f data/hls.json ]; then
  aws s3 cp data/hls.json "s3://$WEB_BUCKET/hls.json" --region "$REGION" \
    --content-type "application/json" --cache-control "public, max-age=300"
fi

if [ "$WEB_ONLY" -eq 0 ]; then
  echo "→ syncing thumbnails → s3://$LIB_BUCKET/thumb/ …"
  aws s3 sync data/thumbs/ "s3://$LIB_BUCKET/thumb/" --region "$REGION" \
    --exclude ".DS_Store" --cache-control "public, max-age=604800"

  echo "→ syncing library → s3://$LIB_BUCKET/media/ (7.1 GB — resumable, --delete keeps"
  echo "  cloud in lockstep with the local library/ source of truth)…"
  aws s3 sync library/ "s3://$LIB_BUCKET/media/" --region "$REGION" --delete \
    --exclude ".DS_Store" --cache-control "public, max-age=604800"
fi

DIST_ID=""
if [ "$NO_INV" -eq 0 ]; then
  echo "→ creating CloudFront invalidation…"
  DIST_ID=$(aws cloudfront list-distributions --region "$REGION" \
    --query "DistributionList.Items[?contains(Aliases.Items, '$DOMAIN')].Id" \
    --output text 2>/dev/null || true)
  if [ -n "$DIST_ID" ] && [ "$DIST_ID" != "None" ]; then
    INV=$(aws cloudfront create-invalidation --region "$REGION" \
      --distribution-id "$DIST_ID" --paths "/*" --query 'Invalidation.Id' --output text)
    echo "  invalidation $INV on distribution $DIST_ID (first 1,000 paths/mo free)"
  else
    echo "  ⚠ no distribution with alias $DOMAIN found yet — skipping invalidation"
  fi
fi

echo "✓ done → https://$DOMAIN"
echo "  smoke: curl -sI https://$DOMAIN/ | head -3"
echo "         curl -sr 0-1023 -o /dev/null -w '%{http_code}\n' https://$DOMAIN/media/<any>.mp4  # expect 206"