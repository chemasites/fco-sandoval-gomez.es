---
name: add-kind
description: Use to add, change or remove a kind of text that the client publishes, or one of its fields ("que pueda publicar conciertos", "añade un campo").
---

In an adopted site (`"adopted": true` in `folio.lock.json`), the menu and the templates are its own: `check-folio.js` says what is missing in them.

1. Edit `folio.json`. A field has `id`, `label`, `type` (`text`, `date`, `choice`, `url`, `image`, `content`, `time`, `number`), and `required` or `options` if needed. Write `title`, `description` and `date` in every kind; the first two are required. `content` goes last. There is one `image`. More dates are allowed; make `date` required when it is the day of an event and not of the text.
   - Without `content` the kind is a card: its row in the list leads to its `url`, or nowhere, and search engines are told to skip its page.
   - `category` (a choice), `location` and `year` have their own place on the panel's sheet. The rest go in a list below.
   - `title_from`, in the kind and not in a field, names the fields that make the title when the author should not write one: `["city", "venue"]`. Then leave out `title` and `description`. The first one is required. Two posts may then share a title, so set `paths_keep_dates = true` under `[slugify]` in the settings of Zola; it moves the posts that exist, so give those an alias.
   - `note` is a line under the field, to warn or explain.
   - `called` is how the panel names the field in a sentence ("la categoría").
2. Create `content/<section>/_index.md` with title, description and `sort_by = "date"`. Add the section to `menu` in `config.toml`, and to `show` in `content/_index.md` if it goes on the home page.
3. Show the new fields in `templates/page.html` and `templates/components/cards.html`. They are in `page.extra`, and `check-folio.js` names the ones that no reader sees. It looks for the name alone, so a field called as one of another kind is not reported: look at the page.
4. Changing a kind with posts: a new required field, or an option that goes, leaves old posts that the client cannot correct. `check-folio.js` names them. Correct the posts in the same commit.
5. To remove a kind: its entry in `folio.json`, its folder in `content/`, its photos in `static/images/`, and its name in `menu` and `show`. Ask first if it has posts of the client.
6. The first field of type `image` or `content` in a site that had none: it now needs a private repository. Add `drafts_repository = "<owner>/<site>-drafts#main"` next to `repository`, run `author-access.js prepare`, and make its token.
7. Try it in `node .github/scripts/author-demo.cjs`: write one, publish it and look at the page. Then `verify-site`.
