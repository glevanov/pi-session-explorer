#!/bin/sh
set -eu

pnpm --package=playwright@1.65.0 dlx -c '
  set -eu
  PLAYWRIGHT_SKIP_BROWSER_GC=1 playwright install --only-shell chromium
  NODE_PATH="$(dirname "$(command -v playwright)")/.." node scripts/screenshots.mjs
'
