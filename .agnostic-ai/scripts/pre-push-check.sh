#!/bin/sh
# Reads the hook event JSON on stdin. Exit 2 blocks the push and shows stderr to the agent.
event=$(cat)
case $event in *push*) ;; *) exit 0 ;; esac

# This file runs from .agnostic-ai/scripts, .claude/hooks or .codex/hooks.
scripts=$(cd "$(dirname "$0")/../.." && pwd)/.github/scripts
folders=$(printf '%s' "$event" | node "$scripts/push-target.js") || {
  echo 'Push blocked: push-target.js could not read the command.' >&2
  exit 2
}

printf '%s\n' "$folders" | while IFS= read -r folder; do
  root=$(git -C "${folder:-/}" rev-parse --show-toplevel 2>/dev/null) || continue
  verify="$root/.github/scripts/verify-site.sh"
  [ -x "$verify" ] || continue
  if [ -f "$root/tools/folio.mjs" ]; then kind=--browser; else kind=--site; fi
  output=$(cd "$root" && "$verify" "$kind" 2>&1 </dev/null) && continue
  # The names of what failed come first, and the rest may be long.
  printf 'Push blocked, site checks failed in %s:\n%s\n' "$root" "$output" | sed -n 1,60p >&2
  exit 2
done
