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
# Left in the shell, it would skip cases here: see panel-tools.cjs.
unset ONLY
step() { echo "==> $*"; }
# What a command says matters only when it fails.
quiet() { "$@" >"$tmp/quiet.log" 2>&1 || { code=$?; cat "$tmp/quiet.log"; exit "$code"; }; }
tmp=$(mktemp -d)
pids=''
trap 'kill $pids 2>/dev/null || true; rm -rf "$tmp"' EXIT
trap 'exit 130' INT TERM

# After an update, the packages of before would check the new core.
[ "$scripts/node_modules/.package-lock.json" -nt "$scripts/package-lock.json" ] || quiet npm ci --prefix "$scripts"
step "Lint and types"
quiet npm run --silent lint --prefix "$scripts"
quiet npm run --silent types --prefix "$scripts"
# Only zola-folio has it: there, a changed core needs a new version. FOLIO_BASE is the commit to compare with.
if [ -f tools/folio.mjs ]; then
  step "The version of the core"
  quiet node tools/folio.mjs check "${FOLIO_BASE:-origin/main}"
fi
step "Kinds of text, and the posts against them"
quiet node "$scripts/check-folio.js"
# Other sites being down must not block a push, so their links are left out.
step "Content and internal links"
quiet zola check --skip-external-links
step "Build"
quiet zola build --output-dir "$tmp/public"
step "Every page"
quiet python3 "$scripts/check-metadata.py" "$tmp/public" --links
step "Script tests"
quiet npm test --prefix "$scripts"
if [ -f tools/folio.test.mjs ]; then quiet node --test --test-reporter spec tools/folio.test.mjs; fi
if $browser; then
  step "The site and the author's page in a browser"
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
  start life-checks
  # The long checks prove the core with the pages of zola-folio, and an adopted site has others.
  if $core && ! grep -q '"adopted": true' folio.lock.json 2>/dev/null; then
    start author-checks
    start trouble-checks
    start publication-checks
    start shelf-checks
  fi
  failed=''
  for check in $checks; do
    log="$tmp/${check%:*}.log"
    if wait "${check#*:}"; then echo "${check%:*}: $(tail -1 "$log")"; else
      failed="$failed ${check%:*}"
      cat "$log"
    fi
  done
  pids=''
  [ -z "$failed" ] || { echo "Failed:$failed" >&2; exit 1; }
fi
# What only this site has to check. It gets the built folder, and --browser when a browser may open.
if [ -e scripts/site-checks.sh ]; then
  step "The checks of this site"
  if $browser; then quiet scripts/site-checks.sh "$tmp/public" --browser; else quiet scripts/site-checks.sh "$tmp/public"; fi
fi
node "$scripts/check-example.js" --warn
echo "All checks passed"
