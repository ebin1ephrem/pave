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
