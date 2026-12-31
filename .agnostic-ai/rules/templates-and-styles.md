---
name: templates-and-styles
description: Tera template and SCSS conventions.
globs: "templates/**/*.html,sass/**/*.scss"
---

Templates:

- Pages extend `templates/base.html`. Reusable pieces go in `partials/` and Tera 2 components in `components/` (called as `{{ <cards.post_card post={page} /> }}`, no import).
- Components only see their parameters. Pass `config` data in explicitly, such as `i18n={config.extra.i18n}`.
- Content embeds `gallery`, `media` and `youtube` (`{% <media align="left"> %}...{% </media> %}`). Wrap their output in `compact`: Markdown parses component output again.
- `default(value=...)` does not replace `null`. Use `a or b` for optional page fields.
- Read user-facing text from `config.extra.i18n`, never hardcode it.
- Exception: `escribir.html` and `clave.html` are for the author alone. Their texts are in Spanish only, in the template and its scripts. `clave.html` does not extend `base.html`, because `main.js` would run twice.
- The policy in `partials/head.html` runs only scripts of this site: no inline `<script>`, no `onclick`, nothing from another domain. Put code in `static/js/` and libraries in `static/js/vendor/`.
- Links respect the current `lang` (ES `/`, EN `/en/`, IT `/it/`).
- Load the site's own CSS and JS with `get_url(path=..., cachebust=true)`. Browsers keep a file for ten minutes, and a new page with an old script can break.
- EN/IT listings read the Spanish section (`get_section` with `lang=config.default_language`); cards carry the post's `lang` attribute.

Styles:

- Everything lives in `sass/style.scss` . Add no inline styles.
- HTML is minified and navigation uses view transitions: avoid whitespace-dependent selectors, and check visual changes and page navigation under `zola serve`.
- Fix the rule that wins the cascade, checking global selectors (`a:hover`, `*`) first. Do not layer overrides on top.
