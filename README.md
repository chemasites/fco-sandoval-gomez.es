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

`/admin/` is where the author writes, publishes and corrects posts without
seeing GitHub. It opens with a password. The panel, the publisher and their checks
come from the private repository `chemasites/zola-folio`, which several sites share:
`folio.lock.json` lists those files, and they change there. `folio.json` says what
each kind of text asks for. To try it on your computer, with a fake GitHub and a copy
of the project:

```bash
npm ci --prefix .github/scripts
node .github/scripts/author-demo.cjs   # http://localhost:1112/admin/
```

- Drafts are saved as he types, in the private repository
  `chemasites/fco-sandoval-gomez.es-drafts`, with the photos he adds.
- Publishing creates or edits an issue here, whose first line says which post it is.
  `publish.yml` turns it into a post, copies its photos and deploys. It accepts only
  the accounts of the repository variable `FOLIO_AUTHORS`.
- Taking a post off the site sets `draft = true` in its file. Publishing it again
  restores its address.

The deploy puts two GitHub tokens into the page and encrypts it
(`.github/scripts/lock-page.js`). If one of these repository secrets is missing, it
leaves the page out and deploys the rest.

| Secret | What it is |
| --- | --- |
| `AUTHOR_PASSWORD` | Six random words: anyone can download the encrypted page and try passwords on it. |
| `AUTHOR_DRAFTS_TOKEN` | Fine-grained token with access to the drafts repository only. Permission: Contents, read and write. |
| `AUTHOR_ISSUES_TOKEN` | Fine-grained token with access to this repository only. Permission: Issues, read and write. |

With the password, someone can publish posts and read the drafts. They cannot change
the code or the thesis annex: no token of the page opens the annex repository.

What he publishes is text, never a program. `onlyText` in `content-creator.js` admits
three pieces of Zola and plain HTML, and refuses the rest. The policy in `policy.html`
lets the browser run only scripts of this site, so load none from another domain and
write none inside a template.

`static/js/vendor/` holds the text editor library, which comes from zola-folio, and the
visit counter of Monitor.io (formerly Cronitor), in a fixed version: `scripts/visits/`
builds it again.

#### Change the password or the tokens

```bash
node .github/scripts/author-access.js status    # what there is, and when the tokens expire
node .github/scripts/author-access.js password  # six random words, left in the clipboard
```

This needs a Mac with `gh`. It stores the new password, deploys and checks that the
live page opens with it. It does not print the password.

If someone else had the password, or a device that remembered it is lost, delete both
tokens in GitHub first. They may have been copied, and a new password does not stop
them. Then make new tokens and change the password.

The first token expires on 31 December 2027, and GitHub sends an email before. Without
new ones, the author cannot save or publish.

Steps for each case:
[rotate-author-access](.agnostic-ai/skills/rotate-author-access.md).

### Thesis annex

`/anexo-tesis/` is a page-turning book, linked from a QR code printed in the
thesis. Its files live in the private repository
`Chemaclass/fco-sandoval-gomez-anexo`, never in this one: it is public, and
search engines read GitHub. The deploy adds them with the secret
`THESIS_ANNEX_TOKEN`, a fine-grained token that can only read that repository, so it
fails if that token expires. To renew it, make one at GitHub with access to that
repository only and Contents, read-only, and store it with
`gh secret set THESIS_ANNEX_TOKEN`, which asks for it without showing it. Without the files, as in
a fresh clone, the page shows a notice.

To see the book locally, or to prepare a new version of the PDF:

```bash
uv run scripts/build-thesis-annex.py path/to/annex.pdf
```

The private repository's `README.md` explains how to publish the result.

The page asks search engines not to index it. GitHub Pages cannot send that
request with a file, so `static/robots.txt` keeps crawlers out of the PDF and
the images. `check-metadata.py` stops the deploy if either protection is lost.

### Checks

From the repository root, with Python 3.11 or newer:

```bash
.github/scripts/verify-site.sh            # content, build, metadata and script tests
.github/scripts/verify-site.sh --site     # the same, and the browser checks
```

CI runs this script too. It ends with `scripts/site-checks.sh`, the checks that only
this site has. One of them, `check-translations.py`, fails when a
post gains an `.en.md` or `.it.md` file, or when a static page loses one.

The browser checks use Google Chrome on a Mac. Elsewhere, install Chromium with
`npx playwright install chromium` from `.github/scripts`, or set
`BROWSER_EXECUTABLE` to a local browser. They serve the build locally and block
third-party requests.
