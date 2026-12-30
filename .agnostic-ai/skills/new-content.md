---
name: new-content
description: Use to add a new artículo, trabajo, investigación or publicación ("new article", "nuevo artículo", "new content").
---

1. Pick the section. Ask for any required field the user has not given; do not invent it.
2. Read a recent published post in that section and copy its frontmatter shape (TOML between `+++`). Leave out `aliases` and `source_issue`: new posts written by hand have neither.
3. Write `content/<section>/YYYY-MM-DD-kebab-slug.md` in Spanish, with no `.en.md` or `.it.md`. The date prefix is not part of the URL.
4. Run `zola check` and offer `zola serve` to preview. Publishing is the `release-content` skill.

Every post needs `title`, `description` (one or two sentences) and `date`. The other fields go under `[extra]`:

| Section | Required | Optional | Body |
| --- | --- | --- | --- |
| `articulos` | `category`: Patrimonio, Reflexiones | `image` | the article |
| `trabajos` | `category`: Rehabilitación, Restauración, Obra nueva, Proyecto, Dirección de obra, Consultoría, Investigación; `location`; `year` | `image` | the project |
| `investigacion` | `category`: Artículo, Libro, Capítulo de Libro, Ponencia, Conferencia; `year` | `original_title`, `coauthors`, `youtube`, links | fixed line |
| `publicaciones` | `source`, `url` | | fixed line |

- `year` is a string: `"2025"` or `"2020-2024"`. Older `investigacion` posts lack it; new ones need it, as in the issue form.
- `image` is a URL, or a path under `static/` such as `images/trabajos/<name>.jpg`.
- Fixed line: `*El contenido completo está disponible en el enlace externo.*`
- Links go last in the frontmatter:

```toml
[[extra.links]]
name = "ResearchGate"
url = "https://..."
```
