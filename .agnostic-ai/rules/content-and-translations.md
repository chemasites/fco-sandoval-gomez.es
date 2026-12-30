---
name: content-and-translations
description: Content model, languages and translations.
globs: "content/**/*.md,config.toml"
---

Spanish is served at `/`, English at `/en/`, Italian at `/it/`.

- Posts are one Spanish `name.md`, never `.en.md` or `.it.md`. The fields of each section are in `.agnostic-ai/skills/new-content.md`.
- Keep existing `aliases` in posts: they redirect retired `/en/` and `/it/` URLs.
- Keep `source_issue` in posts: editing the GitHub issue finds its file through it and overwrites the whole file except `aliases`. After revising such a post by hand, make the same change in the issue.
- Issue forms create posts through `.github/workflows/crear-contenido.yml`.
- Static pages (`_index`, `sobre-mi`, `contacto`, `legal`, `404`) and section `_index.md` files exist as `name.md`, `name.en.md` and `name.it.md`. Change all three in the same commit, translating by hand; a new static page needs all three.
- EN/IT section pages list the Spanish posts, unsorted and unpaginated. Do not copy `sort_by` or `paginate_by` into them.
- UI strings live in `config.toml` under `[extra.i18n.es]`, `[extra.i18n.en]` and `[extra.i18n.it]`. Add every new key to all three.
