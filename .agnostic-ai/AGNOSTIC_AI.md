# fco-sandoval-gomez.es

Portfolio of Francisco Sandoval Gómez (architecture and heritage conservation), built with Zola 0.23.6 and Tera 2. Every push to `main` deploys to GitHub Pages (`.github/workflows/main.yml`).

- Posts are written in Spanish only. Static pages and UI strings exist in Spanish, English and Italian.
- `zola serve` previews at http://127.0.0.1:1111/. `public/` and `static/processed_images/` are generated: never edit them.
- Before a push, run the checks in `.agnostic-ai/skills/verify-site.md`.

Where things are:

- `content/`: posts in `articulos/`, `investigacion/`, `trabajos/`, `publicaciones/`; static pages at the top level
- `templates/`: pages, `components/`, `partials/`
- `sass/style.scss`: the only stylesheet
- `config.toml`: site config and all UI strings
- `.github/scripts/`: checks, and the code that turns issue forms into posts
- `GUIA.md`: the author's guide to publishing through issue forms, in Spanish

Read the matching rule before editing: `.agnostic-ai/rules/content-and-translations.md` for content and UI strings, `.agnostic-ai/rules/templates-and-styles.md` for templates and SCSS.

::target codex
Skills to use without being asked: `new-content` to add a post, `verify-site` before a push, `release-content` to publish. Hand long writing to the `content-editor` agent and styling defects to `style-reviewer`.
::end
