---
name: verify-site
description: Use before a push to validate build, links and locale parity ("verify site", "check the site", "i18n check").
---

Run `.github/scripts/verify-site.sh` from the repository root. CI runs it too. It also checks the scripts with ESLint and TypeScript, and that no key lies in the folder while Zola builds.

Add `--browser` when `content/`, `templates/`, `sass/`, `static/js/` or `config.toml` changed: it tests search, dialogs, mobile layout and redirects in Chrome. Without Chrome, `README.md` explains how to install Chromium.

The script names each step and stops at the first failure. Report it with its file path, fix it, and run the script again. Name any check you could not run.
