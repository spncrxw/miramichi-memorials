#!/bin/bash
# Adams enrichment against PRODUCTION D1, run by launchd every 6 hours
# (ca.miramichimemorials.adams-sync, see install.sh). adamsfh.ca answers 403
# to the Cloudflare Worker, so this step runs from here instead.
#
# Runs `scripts/sync.ts --remote --adams` under Node (tsx): wrangler refuses
# remote bindings under Bun. Output goes to launchd's log file.
set -uo pipefail

CHECKOUT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$CHECKOUT" || exit 1

# Optional credentials for a headless machine, e.g.
#   CLOUDFLARE_API_TOKEN=...   (D1 edit on the account)
#   CLOUDFLARE_ACCOUNT_ID=...
# Without it, wrangler uses the `wrangler login` session.
ENV_FILE="${MM_SYNC_ENV:-$HOME/.config/miramichi-memorials/sync.env}"
if [ -f "$ENV_FILE" ]; then
  set -a; . "$ENV_FILE"; set +a
fi

# One run at a time (a slow run must not overlap the next).
LOCK="${TMPDIR:-/tmp}/miramichi-memorials-adams-sync.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  echo "$(date -u +%FT%TZ) previous run still going ($LOCK); skipping"
  exit 0
fi
trap 'rmdir "$LOCK"' EXIT

echo "$(date -u +%FT%TZ) --- adams sync start ($CHECKOUT, node $(node --version 2>/dev/null || echo missing))"
# MM_SYNC_ARGS overrides the arguments (e.g. "--adams" to try it on the local D1).
# shellcheck disable=SC2086
node_modules/.bin/tsx scripts/sync.ts ${MM_SYNC_ARGS:---remote --adams}
status=$?
echo "$(date -u +%FT%TZ) --- adams sync exit $status"
exit $status
