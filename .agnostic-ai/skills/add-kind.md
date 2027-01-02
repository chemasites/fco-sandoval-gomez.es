---
name: add-kind
description: Use to add, change or remove a kind of text that the client publishes, or one of its fields ("que pueda publicar conciertos", "añade un campo").
---

## Add a kind

1. Add it to `folio.json`, using the reference below.
2. Create `content/<section>/_index.md` with a title, a description and `sort_by = "date"`.
3. Add the section to `menu` in `config.toml`, and to `show` in `content/_index.md` if it goes on the home page.
4. Show its fields (`page.extra.<id>`) in `templates/page.html` and `templates/components/cards.html`. `node .github/scripts/check-folio.js` lists the ones that no template shows. It searches by name, so it misses a field that shares its name with one of another kind.
5. Run `node .github/scripts/life-checks.cjs <id of the kind>`. It publishes a post with every field, and fails if its title, text or links do not appear on the site.
6. Run `node .github/scripts/author-demo.cjs`, publish a post in the panel and look at the page. Finish with `verify-site`.

In an adopted site (`"adopted": true` in `folio.lock.json`), steps 3 and 4 use the site's own menu and templates.

## Change or remove a kind

- **New required field, or an option removed:** older posts become invalid and the client cannot correct them. `check-folio.js` lists them. Fix them in the same commit.
- **First `image` or `content` field in a site that had none:** it now needs a private drafts repository. Add `drafts_repository = "<owner>/<site>-drafts#main"` next to `repository`, run `author-access.js prepare`, and create its token.
- **Remove a kind:** delete its entry in `folio.json`, its folder in `content/`, its photos in `static/images/`, and its name in `menu` and `show`. Ask first if it has the client's posts.

## Reference

Field: `id`, `label`, `type`, and when needed `required`, `options`, `placeholder`, `note` (help under the field) and `called` (its name inside a sentence, such as "la categoría").

Types: `text`, `date`, `choice`, `url`, `image`, `content`, `time`, `number`.

- Every kind has `title`, `description` and `date`. The first two are required.
- Make `date` required when it is the day of an event.
- `content` goes last. A kind has one `image` at most.
- A kind without `content` is a card. Its row in the list links to its `url`, and search engines skip its page.
- `category`, `location` and `year` have their own place in the panel. The other fields go in a list.
- `title_from` is set on the kind, for posts without a title of their own: `["city", "venue"]`. Leave out `title` and `description`, and make the first field required. Two posts can then share a title, so set `paths_keep_dates = true` under `[slugify]` in `config.toml`. That changes the URL of existing posts: give each one an alias.
