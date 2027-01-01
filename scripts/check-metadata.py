"""Check generated metadata and translation destinations after a Zola build."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, unquote
from urllib.robotparser import RobotFileParser
import json
import sys

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.alternates, self.blocks, self.images = {}, {}, [], []
        self.scripts = []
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
        if tag == 'link' and 'hreflang' in attrs:
            self.alternates[attrs['hreflang']] = attrs['href']
        if tag == 'img' and attrs.get('src'):
            self.images.append(attrs['src'])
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

root = Path(sys.argv[1] if len(sys.argv) > 1 else 'public')
parsed = {}
for file in root.rglob('*.html'):
    metadata = Metadata()
    metadata.feed(file.read_text())
    parsed[file] = metadata
    for block in metadata.blocks:
        json.loads(block)

# The two pages of the panel have their own rules: .github/scripts/check-metadata.py.
for name in ('admin', 'clave'):
    parsed.pop(root / name / 'index.html', None)

checked = 0
for file, metadata in parsed.items():
    for language, target in metadata.alternates.items():
        url = urlparse(target)
        assert url.scheme in ('http', 'https'), (file, target)
        assert url.netloc == urlparse(metadata.meta['og:url']).netloc, (file, target)
        target_file = root / unquote(url.path.lstrip('/')) / 'index.html'
        assert target_file.exists(), (file, target)
        if language != 'x-default':
            assert metadata.meta['og:url'] in parsed[target_file].alternates.values(), (file, 'non-reciprocal', target)
        checked += 1

# Content can be renamed or removed by its author. Check page invariants,
# rather than requiring a particular article or exact editorial wording.
for file, metadata in parsed.items():
    if metadata.meta.get('og:type') == 'article':
        assert metadata.headings, (file, 'missing article heading')
        assert metadata.meta['og:title'] == metadata.headings[0].strip(), (file, 'generic sharing title')
        assert metadata.meta['twitter:title'] == metadata.meta['og:title'], (file, 'inconsistent sharing title')
        assert metadata.meta.get('description'), (file, 'missing description')
# Images served from this site must be in the build, the ones of the thesis annex included.
for file, metadata in parsed.items():
    for source in metadata.images:
        url = urlparse(source)
        if url.netloc in ('', urlparse(metadata.meta.get('og:url', '')).netloc) and url.path:
            assert (root / unquote(url.path.lstrip('/'))).exists(), (file, 'missing image', source)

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
for url in hidden:
    for name, text in listings.items():
        assert not any(mark in text for mark in (f'<loc>{url}<', f'<id>{url}<', f'"{url}"')), (url, 'listed in', name)

# The thesis annex. GitHub Pages cannot send a noindex header with a file, so robots.txt
# is all that protects the PDF. This parser is an old and literal one, on purpose.
robots = RobotFileParser()
robots.parse((root / 'robots.txt').read_text().splitlines())
for address in ('/anexo-tesis/', '/en/anexo-tesis/', '/it/anexo-tesis/'):
    page = root / address.strip('/') / 'index.html'
    assert parsed[page].meta['og:url'] in hidden, (address, 'needs noindex')
    assert robots.can_fetch('Googlebot', address), (address, 'a blocked page cannot show its noindex')
    assert not robots.can_fetch('GPTBot', address), (address, 'open to AI crawlers')
for file in (root / 'anexo-tesis').rglob('*'):
    address = '/' + file.relative_to(root).as_posix()
    assert file.is_dir() or file.name == 'index.html' or not robots.can_fetch('Googlebot', address), (address, 'open to crawlers')
print(f'Checked {len(parsed)} HTML files, JSON-LD, {checked} alternate links and article metadata.')
