---
name: release-content
description: Use to publish pending content to production ("publish", "release content", "publica el artículo").
---

1. Check `git status`: only the content to publish is pending, and no post other than the `_draft.md` templates has `draft = true`.
2. Run the `verify-site` checks; all must pass.
3. Commit with Conventional Commits (`feat: add articulo <slug>`) and push to `main`.
4. Find the `Check`, `Check with the thesis annex` and `Deploy` runs for that commit with `gh run list --commit "$(git rev-parse HEAD)"`, then `gh run watch <id> --exit-status` on each.
5. Confirm live: `curl -sI https://fco-sandoval-gomez.es/<section>/<slug>/ | head -1` returns 200 (`<slug>` has no date prefix), and `/en/<section>/` and `/it/<section>/` list the post.

If a run fails, report its URL and the failing step. Do not retry blindly.
