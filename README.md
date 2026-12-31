# Francisco Sandoval Gómez - Portfolio

Portfolio personal de arquitectura y conservación del patrimonio.

## Tech

### Prerequisites

- [Zola](https://www.getzola.org/documentation/getting-started/installation/) (0.23.6 or higher)

### Getting Started

1. Clone the repository:
```bash
git clone https://github.com/chemasites/fco-sandoval-gomez.es.git
cd fco-sandoval-gomez.es
```

2. Run the development server:
```bash
zola serve
```

Open http://127.0.0.1:1111/ in your browser.

### Languages

Spanish is the main language, served at `/`. Posts (`articulos`, `investigacion`,
`trabajos`, `publicaciones`) are published in Spanish only. Static pages and the
UI also exist in English (`/en/`) and Italian (`/it/`). The EN and IT section
pages list the Spanish posts. Search and the Atom feed are Spanish.

No workflow calls an AI or translation service. Translate static pages by hand.
Posts published before September 2026 keep `aliases` for their old `/en/` and
`/it/` URLs, so shared links still land on the Spanish post.

### The author's page

`/escribir/` is where the author writes, publishes and corrects every post,
without seeing GitHub. It opens with a password. Try it on your computer, with a
GitHub that lives in memory and publishes to a copy of the project:

```bash
npm ci --prefix .github/scripts
node .github/scripts/author-demo.cjs   # http://localhost:1112/escribir/
```

How it works:

- What he writes is saved as he types in the private repository of the thesis annex,
  `Chemaclass/fco-sandoval-gomez-anexo`, on its branch `borradores` (`textos/` and
  `fotos/`). He can go on from any device, and nobody else sees it.
- Publishing creates or edits an issue in this repository, with the same text as
  GitHub's form. `crear-contenido.yml` turns it into a post, copies its photos and
  deploys. The page takes its fields from `.github/ISSUE_TEMPLATE/`.
- Taking a post off the site sets `draft = true` in its file. Publishing it again
  brings it back to the same address.

The deploy puts two GitHub keys into the page and encrypts it
(`.github/scripts/lock-page.js`). It needs three repository secrets. If one is
missing, the page is left out and the rest of the site is deployed.

| Secret | What it is |
| --- | --- |
| `AUTHOR_PASSWORD` | Five random words, or 16 characters or more: anyone can download the encrypted page and try passwords on it. |
| `AUTHOR_DRAFTS_TOKEN` | Fine-grained token with access to the annex repository only. Permission: Contents, read and write. |
| `AUTHOR_ISSUES_TOKEN` | Fine-grained token with access to this repository only. Permission: Issues, read and write. |

Whoever has the password can publish posts and read the drafts, but cannot change
the code or the thesis annex: a rule in the annex repository closes its `main` to
direct pushes. Keep that rule.

`static/js/vendor/prosemirror.js` is the text editor library. `npm run vendor` in
`.github/scripts` builds it again.

#### Change the password or the tokens

```bash
node .github/scripts/author-access.js password         # five random words, left in the clipboard
node .github/scripts/author-access.js password custom  # one of your own, typed in a window
```

On a Mac with `gh`, this stores the new password, publishes the page again and checks
that the live one opens with it. It never shows the password.

**If someone else had the password, or a device that remembered it is lost, a new one
is not enough.** Whoever has entered once could copy the two tokens, and those go on
working. Delete both in GitHub first, then make new ones and change the password.

The tokens expire on 31 December 2027. GitHub sends an email before that. If they are
not renewed, the author cannot save and the site cannot be deployed, but it stays up.

The steps for each case are in
[rotate-author-access](.agnostic-ai/skills/rotate-author-access.md). Agents follow
them, and anyone can read them.

### Thesis annex

`/anexo-tesis/` is a page-turning book, linked from a QR code printed in the
thesis. Its files live in the private repository
`Chemaclass/fco-sandoval-gomez-anexo`, never in this one: it is public, and
search engines read GitHub. The deploy adds them with `AUTHOR_DRAFTS_TOKEN`, so
it fails if that token expires (see "The author's page"). Without the files, as in
a fresh clone, the page shows a notice.

To see the book locally, or to prepare a new version of the PDF:

```bash
uv run .github/scripts/build-thesis-annex.py path/to/annex.pdf
```

The private repository's `README.md` explains how to publish the result.

The page asks search engines not to index it. GitHub Pages cannot send that
request with a file, so `static/robots.txt` keeps crawlers out of the PDF and
the images. `check-metadata.py` stops the deploy if either protection is lost.

### Checks

From the repository root, with Python 3.11 or newer:

```bash
.github/scripts/verify-site.sh            # content, build, metadata and script tests
.github/scripts/verify-site.sh --browser  # the same, and the browser checks
```

CI runs this script too. One of its checks, `check-translations.py`, fails when a
post gains an `.en.md` or `.it.md` file, or when a static page loses one.

The browser checks use Google Chrome on a Mac. Elsewhere, install Chromium with
`npx playwright install chromium` from `.github/scripts`, or set
`BROWSER_EXECUTABLE` to a local browser. They serve the build locally and block
third-party requests.
