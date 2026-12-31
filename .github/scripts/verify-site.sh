#!/bin/sh
# Usage: verify-site.sh [--browser]
# Builds into a temporary directory, so a running `zola serve` or public/ is left alone.
set -eu

browser=false
case "${1:-}" in
  '') ;;
  --browser) browser=true ;;
  *) echo "usage: verify-site.sh [--browser]" >&2; exit 64 ;;
esac

cd "$(git rev-parse --show-toplevel)"
scripts=.github/scripts

step() { echo "==> $*"; }

python=
for candidate in python3 python3.14 python3.13 python3.12 python3.11; do
  if "$candidate" -c 'import tomllib' 2>/dev/null; then python=$candidate; break; fi
done
[ -n "$python" ] || { echo "Python 3.11 or newer is required" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

[ -x "$scripts/node_modules/.bin/eslint" ] || npm ci --prefix "$scripts"
step "Lint and types"
npm run --silent lint --prefix "$scripts"
npm run --silent types --prefix "$scripts"

# Other sites being down must not block a push, so their links are left out.
step "Content, frontmatter and internal links"
zola check --skip-external-links
step "Languages and UI strings"
"$python" "$scripts/check-translations.py"
step "Build"
zola build --output-dir "$tmp/public"
step "Page metadata"
"$python" "$scripts/check-metadata.py" "$tmp/public"
step "llms.txt"
"$python" "$scripts/generate-llms.py" "$tmp/public"

step "Script tests"
npm test --prefix "$scripts" -- --runInBand

if $browser; then
  step "Browser checks, and the author's page from end to end"
  chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if [ -z "${BROWSER_EXECUTABLE:-}" ] && [ -x "$chrome" ]; then export BROWSER_EXECUTABLE="$chrome"; fi
  node "$scripts/author-checks.cjs" > "$tmp/author.log" 2>&1 & author=$!
  node "$scripts/browser-checks.cjs" "$tmp/public" || { kill "$author" 2>/dev/null; exit 1; }
  wait "$author" || { cat "$tmp/author.log"; exit 1; }
  tail -1 "$tmp/author.log"
fi

echo "All checks passed"
