---
name: verify-site
description: Use before a push to validate build, links and locale parity ("verify site", "check the site", "i18n check").
---

Run `.github/scripts/verify-site.sh` from the repository root. CI runs it too. It checks the scripts, `folio.json` against the posts and the templates, the panel and the publisher, and then runs `scripts/site-checks.sh`: languages, metadata, `llms.txt` and the thesis annex.

Add `--site` when `content/`, `templates/`, `sass/`, `static/js/` or `config.toml` changed: it tests search, dialogs, mobile layout, redirects and the panel in Chrome. After an update from zola-folio, use `--browser`.

The script names each step and stops at the first failure. Report it with its file path, fix it, and run the script again. Name any check you could not run.
