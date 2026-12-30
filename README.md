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
thesis. Rebuild its images, index and search data from the PDF with:

```bash
uv run .github/scripts/build-thesis-annex.py path/to/annex.pdf
```

Without `data/anexo-tesis.json` the page shows a "coming soon" notice. This
repository is public, so committing those files publishes the annex. They stay in
`.gitignore` until then.

### Checks

Use Zola 0.23.6 to match CI. `.agnostic-ai/scripts/verify-site.sh` runs the
checks below plus `zola check`, and the script tests only when `.github/scripts/`
changed. Add `--browser` for the browser checks. To run them one by one from the
repository root:

```bash
npm ci --prefix .github/scripts
npm test --prefix .github/scripts -- --runInBand
python3 .github/scripts/check-translations.py  # Python 3.11+
zola build
python3 .github/scripts/check-metadata.py
python3 .github/scripts/generate-llms.py
```

`check-translations.py` fails when a post gains an `.en.md` or `.it.md` file, or
when a static page loses one.

For browser checks, install Chromium with `npx playwright install chromium` from
`.github/scripts`, then run `node .github/scripts/browser-checks.cjs public` from
the repository root. Alternatively set `BROWSER_EXECUTABLE` to a local Chrome
binary. The checks serve the build locally and block third-party requests.
They cover keyboard search, image dialogs, mobile layout,
responsive local images, image visibility without JavaScript, search failures,
Spanish-only posts in the EN/IT sections, and old post URL redirects.
