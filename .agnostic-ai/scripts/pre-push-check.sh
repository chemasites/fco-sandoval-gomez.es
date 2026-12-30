#!/bin/sh
# Reads the hook event JSON on stdin. Exit 2 blocks the push and shows stderr to the agent.
grep -Eq 'git( +-[^ ]+( +(\\"[^"]*\\"|[^ -][^ ]*))?)* +push' || exit 0

root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
verify="$root/.agnostic-ai/scripts/verify-site.sh"
[ -x "$verify" ] || exit 0

output=$("$verify" 2>&1) && exit 0
printf 'Push blocked, site checks failed:\n%s\n' "$output" | tail -40 >&2
exit 2
