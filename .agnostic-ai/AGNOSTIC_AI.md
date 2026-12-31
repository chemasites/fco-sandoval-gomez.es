# fco-sandoval-gomez.es

Portfolio of Francisco Sandoval Gómez (architecture and heritage conservation), built with Zola and Tera 2. Every push to `main` deploys to GitHub Pages (`.github/workflows/main.yml`).

- Posts are written in Spanish only. Static pages and UI strings exist in Spanish, English and Italian.
- `zola serve` previews at http://127.0.0.1:1111/.
- Before a push, run the checks in `.agnostic-ai/skills/verify-site.md`.
- If `.claude/skills/` or `.agents/skills/` is missing, run `agnostic-ai sync`: a fresh clone has no skills and no check before a push until then.

Where things are:

- `content/`: posts in `articulos/`, `investigacion/`, `trabajos/`, `publicaciones/`; static pages at the top level
- `templates/`: pages, `components/`, `partials/`
- `sass/style.scss`: the only stylesheet
- `config.toml`: site config and all UI strings
- `static/js/escribir/`: the page where the author writes; `node .github/scripts/author-demo.cjs` runs it with a pretend GitHub
- `.github/scripts/`: checks, and the code that turns what the author sends into posts
- `GUIA.md`: the author's guide to his page, in Spanish

Read the matching rule before editing: `.agnostic-ai/rules/content-and-translations.md` for content and UI strings, `.agnostic-ai/rules/templates-and-styles.md` for templates and SCSS.

::target codex
Skills to use without being asked: `new-content` to add a post, `verify-site` before a push, `release-content` to publish. Hand long writing to the `content-editor` agent and styling defects to `style-reviewer`.
::end
