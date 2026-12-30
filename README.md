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

### Thesis annex

`/anexo-tesis/` is a page-turning book, linked from a QR code printed in the
thesis. Its files live in the private repository
`Chemaclass/fco-sandoval-gomez-anexo`, never in this one: it is public, and
search engines read GitHub. The deploy adds them from the day set in
`.github/workflows/main.yml`, with the read-only key in the `ANNEX_DEPLOY_KEY`
secret. Until then the page shows a notice.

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
