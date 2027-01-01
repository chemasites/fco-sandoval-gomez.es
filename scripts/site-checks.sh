#!/bin/sh
# What only this site checks: three languages, the thesis annex and the pages of its design. verify-site.sh runs it.
# Usage: site-checks.sh <built folder> [--browser]
set -eu
public=$1
python=
for candidate in python3 python3.14 python3.13 python3.12 python3.11; do
  if "$candidate" -c 'import tomllib' 2>/dev/null; then python=$candidate; break; fi
done
[ -n "$python" ] || { echo "Python 3.11 or newer is required" >&2; exit 1; }
"$python" scripts/check-translations.py
"$python" scripts/check-metadata.py "$public"
"$python" scripts/generate-llms.py "$public"
if [ "${2:-}" = --browser ]; then node scripts/browser-checks.cjs "$public"; fi
