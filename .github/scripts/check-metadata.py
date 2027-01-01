"""Check generated metadata and translation destinations after a Zola build.

Usage: check-metadata.py [public] [--links]
A text may link to another that its author took off. That must not stop what he publishes, so a link that leads nowhere is an
error only with --links, for who works on the site.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, unquote
import json
import re
import sys

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.blocks, self.images = {}, [], []
        self.scripts, self.links = [], []
        self.in_json = False
        self.in_h1 = False
        self.headings = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'h1':
            self.in_h1 = True
            self.headings.append('')
        if tag == 'meta':
            self.meta[attrs.get('name', attrs.get('property', attrs.get('http-equiv')))] = attrs.get('content')
        if tag == 'img' and attrs.get('src'):
            self.images.append(attrs['src'])
        if tag == 'link' and attrs.get('rel') in ('preload', 'icon'):
            self.images.append(attrs['href'])
        if tag == 'meta' and attrs.get('property') == 'og:image':
            self.images.append(attrs['content'])
        if tag == 'a' and attrs.get('href'):
            self.links.append(attrs['href'])
        if tag == 'script' and attrs.get('src'):
            self.scripts.append(attrs['src'])
        if tag == 'script' and attrs.get('type') == 'application/ld+json':
            self.in_json = True
            self.blocks.append('')

    def handle_data(self, data):
        if self.in_h1:
            self.headings[-1] += data
        if self.in_json:
            self.blocks[-1] += data

    def handle_endtag(self, tag):
        if tag == 'h1':
            self.in_h1 = False
        if tag == 'script':
            self.in_json = False

paths = [word for word in sys.argv[1:] if not word.startswith('--')]
root = Path(paths[0] if paths else 'public')
parsed = {}
for file in root.rglob('*.html'):
    metadata = Metadata()
    metadata.feed(file.read_text())
    parsed[file] = metadata
    for block in metadata.blocks:
        json.loads(block)

# The author's page takes the look of a post from these classes and colours of the site.
def check_look(css, source):
    for name in ('container', 'page-header', 'article-page', 'article-header', 'article-body', 'post-meta', 'btn-primary', 'view-all', 'prose', 'category', 'date'):
        assert f'.{name}' in css, (name, f'the panel needs this class in {source}')
    for name in ('bg', 'bg-light', 'text', 'text-light', 'primary', 'accent', 'accent-light', 'border', 'highlight', 'shadow'):
        assert f'--color-{name}:' in css, (name, f'the panel needs this colour in {source}')

lock = Path(__file__).resolve().parents[2] / 'folio.lock.json'
if lock.exists() and json.loads(lock.read_text()).get('adopted'):
    # The pages of an adopted site are its own business. The panel holds the keys, so the strict rules stay for its two pages.
    site_map = root / 'sitemap.xml'
    config = next(file for file in (lock.with_name('zola.toml'), lock.with_name('config.toml')) if file.exists())
    address = re.search(r'^base_url = "(.+?)/?"', config.read_text(), re.M)
    assert address, (config, 'must say base_url = "https://...", with those spaces and quotes')
    for name in ('admin', 'clave'):
        page = root / name / 'index.html'
        found = parsed.get(page)
        assert found, (page, 'missing')
        policy = found.meta.get('Content-Security-Policy', '')
        assert "script-src 'self'" in policy and "object-src 'none'" in policy, (page, 'lets any script run')
        assert 'noindex' in found.meta.get('robots', ''), (page, 'must stay out of search engines')
        for source in found.scripts:
            assert source.startswith(f'{address[1]}/js/'), (page, 'script of others', source)
        assert not site_map.exists() or f'/{name}/<' not in site_map.read_text(), (site_map, f'must not list /{name}/')
    assert (root / 'admin.css').exists(), 'the panel has no styles: sass/admin.scss'
    check_look((root / 'admin.css').read_text(), 'sass/admin.scss')
    print(f'Checked the panel, and the structured data of {len(parsed)} HTML files.')
    sys.exit()

# Content can be renamed or removed by its author. Check page invariants,
# rather than requiring a particular article or exact editorial wording.
for file, metadata in parsed.items():
    if metadata.meta.get('og:type') == 'article':
        assert metadata.headings, (file, 'missing article heading')
        assert metadata.meta['og:title'] == metadata.headings[0].strip(), (file, 'generic sharing title')
        assert metadata.meta.get('description'), (file, 'missing description')
# Images, fonts and icons of this site must be in the build.
for file, metadata in parsed.items():
    for source in metadata.images:
        url = urlparse(source)
        if url.netloc in ('', urlparse(metadata.meta.get('og:url', '')).netloc) and url.path:
            assert (root / unquote(url.path.lstrip('/'))).exists(), (file, 'missing file', source)

# A link inside the site leads to a page, and in one step: without its last slash the host sends the reader on.
for file, metadata in parsed.items():
    for link in metadata.links:
        url = urlparse(link)
        if url.netloc in ('', urlparse(metadata.meta.get('og:url', '')).netloc) and url.scheme in ('', 'http', 'https') and url.path:
            target = root / unquote(url.path.lstrip('/'))
            if not ((target / 'index.html').exists() if url.path.endswith('/') else target.is_file()):
                assert '--links' not in sys.argv, (file, 'leads nowhere, or lacks the last slash', link)
                print(f'::warning::{file.relative_to(root)} has a link that leads nowhere, or lacks the last slash: {link}')

# Only programs of this site may run in it.
for file, metadata in parsed.items():
    assert metadata.meta.get('refresh') or "script-src 'self'" in metadata.meta.get('Content-Security-Policy', ''), (file, 'lets any script run')
    for source in metadata.scripts:
        assert urlparse(source).netloc in ('', urlparse(metadata.meta['og:url']).netloc), (file, 'script of others', source)

# Pages that ask to stay out of search engines must not be offered to them elsewhere.
listings = {name: (root / name).read_text() for name in ('sitemap.xml', 'atom.xml', 'search_index.es.js')}
hidden = {
    metadata.meta['og:url'] for file, metadata in parsed.items()
    if file.name == 'index.html' and 'og:url' in metadata.meta and 'noindex' in metadata.meta['robots']
}
cards = {metadata.meta['og:url'] for metadata in parsed.values() if metadata.meta.get('og:type') == 'article'}
for url in hidden:
    for name, text in listings.items():
        # A card has no page worth finding, but readers of the feed and of the site's own search do want it.
        if url in cards and name != 'sitemap.xml':
            continue
        assert not any(mark in text for mark in (f'<loc>{url}<', f'<id>{url}<', f'"{url}"')), (url, 'listed in', name)

check_look((root / 'style.css').read_text(), 'style.scss')
post = next((file.read_text() for file, metadata in parsed.items() if metadata.meta.get('og:type') == 'article'), '')
for name in ('article-page', 'article-header', 'article-body'):
    assert not post or name in post, (name, 'page.html must use this class, as the panel does')
print(f'Checked {len(parsed)} HTML files, their structured data and their policy.')
