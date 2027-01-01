---
name: new-content
description: Use to add a new artículo, trabajo, investigación or publicación ("new article", "nuevo artículo", "new content").
---

1. Pick the section. Ask for any required field the user has not given; do not invent it.
2. Read a recent published post in that section and copy its frontmatter shape (TOML between `+++`). Leave out `aliases` and `source_issue`: new posts written by hand have neither.
3. Write `content/<section>/YYYY-MM-DD-kebab-slug.md` in Spanish. The date prefix is not part of the URL.
4. Run `zola check` and offer `zola serve` to preview. Publishing is the `release-content` skill.

Every post needs `title`, `description` (one or two sentences) and `date`. The other fields go under `[extra]`:

| Section | Required | Optional | Body |
| --- | --- | --- | --- |
| `articulos` | `category` | `image` | the article |
| `trabajos` | `category`, `location`, `year` | `image` | the project |
| `investigacion` | `category` | `year`, `original_title`, `coauthors`, `url`, `youtube` | fixed line |
| `publicaciones` | `source`, `url` | | fixed line |

- `category` is one of the `options` of that kind in `folio.json`.
- `year` is a string: `"2025"` or `"2020-2024"`.
- `image` is a URL, or a path under `static/` such as `images/trabajos/<name>.jpg`.
- Fixed line: `*El contenido completo está disponible en el enlace externo.*`
- `url` of an `investigacion` is its page in ResearchGate.
