#! /bin/bash
# Purge long-cached pages from Cloudflare Workers Cache (cache tags set in
# src/server/cachePolicy.ts), so the site shows newly synced menu data.
#
# Usage:
#   scripts/purgeCdnCache.sh --changed <dir>   purge the cafes named by the
#       marker files in <dir> (the uploader writes one per cafe whose data
#       changed) plus the pages that mix cafes; does nothing if <dir> is empty
#   scripts/purgeCdnCache.sh --all              purge every cached page
#
# Workers Cache can only be purged from inside the Worker, so this calls the
# site's purge endpoint (src/server/edgeWorker.ts). Needs CACHE_PURGE_SECRET
# (same value as the Worker secret); CLOUDFLARE_SITE_URL overrides the target
# (default https://janjum.com). Without the secret it warns and exits 0, so a
# sync never fails over it.

set -euo pipefail

CROSS_CAFE_TAG="cross-cafe"
CAFE_TAG_PREFIX="cafe-"
CLOUDFLARE_SITE_URL="${CLOUDFLARE_SITE_URL:-https://janjum.com}"

TAGS=()
case "${1:-}" in
  --changed)
    CHANGED_DIR="${2:?--changed needs a directory}"
    if [ -z "$(ls -A "$CHANGED_DIR" 2>/dev/null)" ]; then
      echo "No menu data changed; keeping the CDN cache"
      exit 0
    fi
    for marker in "$CHANGED_DIR"/*; do
      TAGS+=("${CAFE_TAG_PREFIX}$(basename "$marker")")
    done
    TAGS+=("$CROSS_CAFE_TAG")
    tags_json=$(printf '"%s",' "${TAGS[@]}")
    body="{\"tags\":[${tags_json%,}]}"
    echo "Menu data changed for: $(ls "$CHANGED_DIR" | tr '\n' ' ')"
    ;;
  --all)
    TAGS=("everything")
    body='{"all":true}'
    ;;
  *)
    echo "Usage: $0 --changed <dir> | --all"
    exit 1
    ;;
esac

if [ -z "${CACHE_PURGE_SECRET:-}" ]; then
  echo "::warning::CACHE_PURGE_SECRET is not set; skipping the CDN purge. Pages refresh within 30 days or on the next deploy."
  exit 0
fi

response_file=$(mktemp)
trap 'rm -f "$response_file"' EXIT

status=$(curl --silent --show-error --output "$response_file" \
  --write-out '%{http_code}' \
  --request POST "${CLOUDFLARE_SITE_URL}/api/cache/purge" \
  --header "Authorization: Bearer ${CACHE_PURGE_SECRET}" \
  --header "Content-Type: application/json" \
  --data "$body")

if [ "$status" != "200" ]; then
  echo "CDN purge failed with HTTP $status:"
  cat "$response_file"
  echo ""
  exit 1
fi
echo "Purged Cloudflare cache tags: ${TAGS[*]}"
