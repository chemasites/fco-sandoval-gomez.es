#!/bin/sh
# Usage: verify-site.sh [--site | --browser]
# --site adds the browser checks of this site. --browser adds the long ones of the core too: use it after an update.
# Builds into a temporary folder, so a running `zola serve` is left alone.
set -eu
browser=false
core=false
case "${1:-}" in
  '') ;;
  --site) browser=true ;;
  --browser) browser=true core=true ;;
  *) echo "usage: verify-site.sh [--site | --browser]" >&2; exit 64 ;;
esac
cd "$(git rev-parse --show-toplevel)"
scripts=.github/scripts
step() { echo "==> $*"; }
tmp=$(mktemp -d)
pids=''
trap 'kill $pids 2>/dev/null || true; rm -rf "$tmp"' EXIT
trap 'exit 130' INT TERM

[ -x "$scripts/node_modules/.bin/eslint" ] || npm ci --prefix "$scripts"
step "Lint and types"
npm run --silent lint --prefix "$scripts"
npm run --silent types --prefix "$scripts"
# Only zola-folio has it: there, a changed core needs a new version. FOLIO_BASE is the commit to compare with.
if [ -f tools/folio.mjs ]; then
  step "The version of the core"
  node tools/folio.mjs check "${FOLIO_BASE:-origin/main}"
fi
step "Kinds of text, and the posts against them"
node "$scripts/check-folio.js"
# Other sites being down must not block a push, so their links are left out.
step "Content and internal links"
zola check --skip-external-links
step "Build"
zola build --output-dir "$tmp/public"
step "Every page"
python3 "$scripts/check-metadata.py" "$tmp/public"
step "Script tests"
npm test --prefix "$scripts"
if [ -f tools/folio.test.mjs ]; then node --test tools/folio.test.mjs; fi
if $browser; then
  step "The site and the author's page in a browser"
  chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if [ -z "${BROWSER_EXECUTABLE:-}" ] && [ -x "$chrome" ]; then export BROWSER_EXECUTABLE="$chrome"; fi
  # Each one has its own port, folder and browser, so they run together.
  checks=''
  start() {
    name=$1
    shift
    node "$scripts/$name.cjs" "$@" >"$tmp/$name.log" 2>&1 &
    pids="$pids $!"
    checks="$checks $name:$!"
  }
  start browser-checks "$tmp/public"
  start panel-checks
  # The long checks prove the core with the pages of zola-folio, and an adopted site has others.
  if $core && ! grep -q '"adopted": true' folio.lock.json 2>/dev/null; then
    start author-checks
    start publication-checks
    start shelf-checks
  fi
  failed=''
  for check in $checks; do
    wait "${check#*:}" || failed="$failed ${check%:*}"
    cat "$tmp/${check%:*}.log"
  done
  pids=''
  [ -z "$failed" ] || { echo "Failed:$failed" >&2; exit 1; }
fi
# What only this site has to check. It gets the built folder, and --browser when a browser may open.
if [ -e scripts/site-checks.sh ]; then
  step "The checks of this site"
  if $browser; then scripts/site-checks.sh "$tmp/public" --browser; else scripts/site-checks.sh "$tmp/public"; fi
fi
node "$scripts/check-example.js" --warn
echo "All checks passed"
