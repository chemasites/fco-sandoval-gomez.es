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
# The commit to compare the version of the core with.
main=${FOLIO_BASE:-origin/main}

# A push asks again for what an agent has just checked. The same files, with the same programs, need it once.
state() (
  set +e
  {
    echo "$*" "${BROWSER_ENGINE:-}" "${BROWSER_EXECUTABLE:-}"
    git merge-base "$main" HEAD
    zola --version
    node --version
    python3 --version
    git ls-files -coz --exclude-standard | xargs -0 cksum
  } 2>/dev/null | cksum
)
passed=$(git rev-parse --git-path folio-passed)
now=$(state "$@")
if [ "$(cat "$passed" 2>/dev/null)" = "$now" ]; then echo "These files have passed already. To check them again: rm $passed"; exit; fi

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
# Only zola-folio has it: there, a changed core needs a new version.
if [ -f tools/folio.mjs ]; then
  step "The version of the core"
  quiet node tools/folio.mjs check "$main"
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
# These do not touch each other, so they run together.
checks=''
start() {
  name=$1
  shift
  "$@" >"$tmp/$name.log" 2>&1 &
  pids="$pids $!"
  checks="$checks $name:$!"
}
finish() {
  failed=''
  for check in $checks; do
    if wait "${check#*:}"; then echo "${check%:*} passed"; else failed="$failed ${check%:*}"; fi
  done
  checks='' pids=''
  [ -n "$failed" ] || return 0
  echo "Failed:$failed"
  for name in $failed; do cat "$tmp/$name.log"; done
  exit 1
}
step "Tests"
start script-tests npm test --prefix "$scripts"
if [ -f tools/folio.test.mjs ]; then start tool-tests node --test --test-reporter dot tools/*.test.mjs; fi
finish
if $browser; then
  step "The site and the panel in a browser"
  start browser-checks node "$scripts/browser-checks.cjs" "$tmp/public"
  areas='panel life'
  # The long checks prove the core with the pages of zola-folio, and an adopted site has others.
  if $core && ! grep -q '"adopted": true' folio.lock.json 2>/dev/null; then areas="$areas author trouble publication shelf"; fi
  for area in $areas; do
    start "$area-checks" node "$scripts/$area-checks.cjs"
    # A machine of GitHub has few cores. With seven browsers at once, some pages do not answer in time.
    if [ "$area" = life ] && [ "$(getconf _NPROCESSORS_ONLN)" -le 4 ]; then finish; fi
  done
  finish
fi
# What only this site has to check. It gets the built folder, and --browser when a browser may open.
if [ -e scripts/site-checks.sh ]; then
  step "The checks of this site"
  if $browser; then quiet scripts/site-checks.sh "$tmp/public" --browser; else quiet scripts/site-checks.sh "$tmp/public"; fi
fi
node "$scripts/check-example.js" --warn
# Somebody may have changed them meanwhile, and a sandbox may not let it write in .git.
[ "$(state "$@")" != "$now" ] || { echo "$now" >"$passed"; } 2>/dev/null || true
echo "All checks passed"
