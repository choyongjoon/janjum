#! /bin/bash
# Purge long-cached pages from the CDN (cache tags set in
# src/server/cachePolicy.ts), so the site shows newly synced menu data.
#
# Usage:
#   scripts/purgeCdnCache.sh --changed <dir>   purge the cafes named by the
#       marker files in <dir> (the uploader writes one per cafe whose data
#       changed) plus the pages that mix cafes; does nothing if <dir> is empty
#   scripts/purgeCdnCache.sh --all              purge every long-cached page
#
# Purges every CDN that has credentials set; one with none is skipped with a
# warning, so a sync never fails over a missing secret.
# - Cloudflare Workers Cache: CACHE_PURGE_SECRET (same value as the Worker
#   secret). Workers Cache can only be purged from inside the Worker, so this
#   calls the site's purge endpoint (src/server/edgeWorker.ts) at
#   CLOUDFLARE_SITE_URL (default https://janjum.com).
# - Vercel, until DNS moves to Cloudflare: VERCEL_TOKEN and VERCEL_PROJECT_ID
#   (and VERCEL_TEAM_ID for a team project). "Invalidate" marks pages stale:
#   the next visitor still gets the cached copy while the CDN refreshes it.

set -euo pipefail

ALL_PAGES_TAG="pages"
CROSS_CAFE_TAG="cross-cafe"
CAFE_TAG_PREFIX="cafe-"
# Vercel accepts at most 16 tags per invalidation request.
MAX_TAGS_PER_REQUEST=16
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
    echo "Menu data changed for: $(ls "$CHANGED_DIR" | tr '\n' ' ')"
    ;;
  --all)
    TAGS=("$ALL_PAGES_TAG")
    ;;
  *)
    echo "Usage: $0 --changed <dir> | --all"
    exit 1
    ;;
esac

response_file=$(mktemp)
trap 'rm -f "$response_file"' EXIT

# json_array <items...> prints ["a","b"]
json_array() {
  local json
  json=$(printf '"%s",' "$@")
  echo "[${json%,}]"
}

# post <url> <auth header> <body>; returns 1 on a non-200 answer
post() {
  local status
  status=$(curl --silent --show-error --output "$response_file" \
    --write-out '%{http_code}' \
    --request POST "$1" \
    --header "$2" \
    --header "Content-Type: application/json" \
    --data "$3")
  if [ "$status" != "200" ]; then
    echo "CDN purge failed with HTTP $status:"
    cat "$response_file"
    echo ""
    return 1
  fi
}

purge_cloudflare() {
  if [ -z "${CACHE_PURGE_SECRET:-}" ]; then
    echo "::warning::CACHE_PURGE_SECRET is not set; skipping the Cloudflare purge."
    return
  fi
  local body
  if [ "${TAGS[*]}" = "$ALL_PAGES_TAG" ]; then
    body='{"all":true}'
  else
    body="{\"tags\":$(json_array "${TAGS[@]}")}"
  fi
  post "${CLOUDFLARE_SITE_URL}/api/cache/purge" \
    "Authorization: Bearer ${CACHE_PURGE_SECRET}" "$body" || return 1
  echo "Purged Cloudflare cache tags: ${TAGS[*]}"
}

purge_vercel() {
  if [ -z "${VERCEL_TOKEN:-}" ] || [ -z "${VERCEL_PROJECT_ID:-}" ]; then
    echo "VERCEL_TOKEN or VERCEL_PROJECT_ID is not set; skipping the Vercel purge."
    return
  fi
  local query="projectIdOrName=${VERCEL_PROJECT_ID}"
  if [ -n "${VERCEL_TEAM_ID:-}" ]; then
    query="${query}&teamId=${VERCEL_TEAM_ID}"
  fi
  local start batch
  for ((start = 0; start < ${#TAGS[@]}; start += MAX_TAGS_PER_REQUEST)); do
    batch=("${TAGS[@]:start:MAX_TAGS_PER_REQUEST}")
    post "https://api.vercel.com/v1/edge-cache/invalidate-by-tags?${query}" \
      "Authorization: Bearer ${VERCEL_TOKEN}" \
      "{\"tags\":$(json_array "${batch[@]}"),\"target\":\"production\"}" ||
      return 1
    echo "Invalidated Vercel cache tags: ${batch[*]}"
  done
}

# Try every CDN even if one fails, then report the failure.
failed=0
purge_cloudflare || failed=1
purge_vercel || failed=1
exit "$failed"
