---
name: content-and-translations
description: Content model, languages and translations.
globs: "content/**/*.md,config.toml"
---

Spanish is served at `/`, English at `/en/`, Italian at `/it/`.

- Posts are one Spanish `name.md`, never `.en.md` or `.it.md`. The fields of each section are in `.agnostic-ai/skills/new-content.md`.
- Keep existing `aliases` in posts: they redirect retired `/en/` and `/it/` URLs.
- Keep `source_issue` in posts: an edited issue finds its file through it, rewrites the text and the fields of the form, and keeps the rest (`aliases`, `youtube`, links).
- A post with `draft = true` was taken off the site by its author, who can publish it again. Do not delete it.
- Posts are created and corrected through `.github/workflows/crear-contenido.yml`, from the author's page (`/escribir/`) or from the issue forms. The page takes its fields from `.github/ISSUE_TEMPLATE/`. See "The author's page" in `README.md`.
- `/escribir/` and its door `clave.md` are for the author alone: `private = true` leaves them without translations and without scripts of others.
- Static pages (`_index`, `sobre-mi`, `contacto`, `legal`, `404`) and section `_index.md` files exist as `name.md`, `name.en.md` and `name.it.md`. Change all three in the same commit, translating by hand; a new static page needs all three.
- EN/IT section pages list the Spanish posts, unsorted and unpaginated. Do not copy `sort_by` or `paginate_by` into them.
- `/anexo-tesis/` is printed as a QR code in the author's thesis: never change or remove that URL.
- Never commit the annex files (`data/anexo-tesis.json`, `static/anexo-tesis/`), not even after they are published. They live in a private repository and the deploy adds them; see "Thesis annex" in `README.md`.
- To hide a page from search engines, set `noindex = true` under `[extra]` and `in_search_index = false`. The robots tag and the sitemap follow.
- UI strings live in `config.toml` under `[extra.i18n.es]`, `[extra.i18n.en]` and `[extra.i18n.it]`. Add every new key to all three.
