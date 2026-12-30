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

node_modules() { [ -d "$scripts/node_modules" ] || npm ci --prefix "$scripts"; }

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

base=$(git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD)
if [ -n "$(git diff --name-only "$base" -- "$scripts"; git ls-files --others --exclude-standard -- "$scripts")" ]; then
  step "Script tests"
  node_modules
  npm test --prefix "$scripts" -- --runInBand
fi

if $browser; then
  step "Browser checks"
  node_modules
  chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if [ -z "${BROWSER_EXECUTABLE:-}" ] && [ -x "$chrome" ]; then export BROWSER_EXECUTABLE="$chrome"; fi
  node "$scripts/browser-checks.cjs" "$tmp/public"
fi

# Last, and only a warning: a page can be fine while the site it links to is down.
step "External links"
zola check > "$tmp/links.log" 2>&1 || { echo "WARNING: some external links failed, which does not block a push:"; grep 'Broken link' "$tmp/links.log" || cat "$tmp/links.log"; }

echo "All checks passed"
