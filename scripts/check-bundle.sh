#!/usr/bin/env bash
# Fails if any banned term appears in the built site (JS, CSS, HTML, JSON) that users download.
# Run after `vite build`. The .htaccess redirects are server config, not served content.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d dist ] || { echo "dist/ not found: run the build first" >&2; exit 2; }
if grep -rniwoFf framework/banned-terms.txt dist --include='*.js' --include='*.css' --include='*.html' --include='*.json' --include='*.txt' --include='*.svg'; then
  echo "Banned terms found in the built bundle (listed above)." >&2
  exit 1
fi
echo "Bundle is clean of banned terms."

# Held-back stage detail (src/site/stage-detail-content.ts). While SHOW_STAGE_DETAIL is false in
# src/site/config.ts, none of these sentences may reach the published files.
if grep -q '^export const SHOW_STAGE_DETAIL = false;' src/site/config.ts; then
  held_back=(
    "Target users have tried the concept or prototype, and their feedback changed something."
    "Runway sheet, pitch deck, funder correspondence, commitment letters."
    "Missing uploads lower confidence; they do not cancel a written answer."
    "A stage drops only when there is proof of loss, a pivot, or an earlier over-score."
    "A dimension nobody mentioned stays where it was."
    "Where two stages are arguable, the lower one is taken."
  )
  found=0
  for sentence in "${held_back[@]}"; do
    if grep -rlF --include='*.js' --include='*.css' --include='*.html' --include='*.json' --include='*.txt' "$sentence" dist; then
      echo "Held-back stage detail found in the built bundle: \"$sentence\"" >&2
      found=1
    fi
  done
  [ "$found" -eq 0 ] || exit 1
  echo "Bundle holds back the full stage detail (SHOW_STAGE_DETAIL is false)."
fi
