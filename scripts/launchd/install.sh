#!/bin/bash
# Install (or remove) the launchd job that runs Adams enrichment against
# production every 6 hours from this checkout. Run it on the machine itself,
# as the user whose `wrangler login` session (or sync.env token) it should use.
#
#   scripts/launchd/install.sh              install / reinstall, run once now
#   scripts/launchd/install.sh --dry-run    print the rendered plist only
#   scripts/launchd/install.sh --uninstall  stop and remove the job
#
# Logs: ~/Library/Logs/miramichi-memorials/adams-sync.log
set -euo pipefail

LABEL="ca.miramichimemorials.adams-sync"
HERE="$(cd "$(dirname "$0")" && pwd)"
CHECKOUT="$(cd "$HERE/../.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOGDIR="$HOME/Library/Logs/miramichi-memorials"
DOMAIN="gui/$(id -u)"

case "${1:-}" in
  --uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Removed $LABEL."
    exit 0 ;;
  --dry-run|"") ;;
  *) echo "usage: $0 [--dry-run|--uninstall]" >&2; exit 2 ;;
esac

# launchd starts jobs with a bare PATH: bake in where node lives now.
NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "node not found on PATH (Node 22+ needed; e.g. brew install node)." >&2
  exit 1
fi
PATH_FOR_JOB="$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

render() {
  sed -e "s#__CHECKOUT__#$CHECKOUT#g" \
      -e "s#__PATH__#$PATH_FOR_JOB#g" \
      -e "s#__LOGDIR__#$LOGDIR#g" \
      "$HERE/$LABEL.plist.template"
}

if [ "${1:-}" = "--dry-run" ]; then
  render
  exit 0
fi

# Preflight: dependencies installed, credentials work.
if [ ! -x "$CHECKOUT/node_modules/.bin/tsx" ]; then
  echo "Run 'bun install' in $CHECKOUT first (tsx is a devDependency)." >&2
  exit 1
fi
if ! (cd "$CHECKOUT" && PATH="$PATH_FOR_JOB" node_modules/.bin/wrangler whoami >/dev/null 2>&1); then
  echo "wrangler isn't authenticated: run 'bunx wrangler login' (or create ~/.config/miramichi-memorials/sync.env with CLOUDFLARE_API_TOKEN)." >&2
  exit 1
fi

mkdir -p "$LOGDIR" "$(dirname "$PLIST")"
chmod +x "$HERE/adams-sync.sh"
render > "$PLIST"
plutil -lint "$PLIST" >/dev/null

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Installed $LABEL from $CHECKOUT (node: $NODE)."
echo "It runs now and every 6 hours. Follow it with:"
echo "  tail -f $LOGDIR/adams-sync.log"
