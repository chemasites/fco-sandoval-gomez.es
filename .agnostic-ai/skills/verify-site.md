---
name: verify-site
description: Use before a push to validate build, links and locale parity ("verify site", "check the site", "i18n check").
---

Run `.agnostic-ai/scripts/verify-site.sh` from the repository root. It runs, in order:

1. `zola check --skip-external-links`: content, frontmatter and internal links.
2. `check-translations.py`: posts are Spanish-only, static pages have all three languages, UI keys match.
3. `zola build` into a temporary directory, then `check-metadata.py` and `generate-llms.py` on the result.
4. The script tests, when `.github/scripts/` changed.
5. External links. A failure here is only a warning, because the other site may be down: report it, do not remove the link.

Add `--browser` when `content/`, `templates/`, `sass/`, `static/js/` or `config.toml` changed: it tests search, dialogs, mobile layout and redirects in Chrome. Without Chrome, `README.md` explains how to install Chromium.

The script stops at the first failure. Report it with its file path, fix it, and run the script again. Name any check you could not run.
