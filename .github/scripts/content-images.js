const path = require('path');
const { FormError } = require('./content-creator');

// Photos come from GitHub's form, or from the private repository of the author's page.
const ASSET_URL = /https:\/\/github\.com\/(?:user-attachments\/assets|(?<drafts>[\w.-]+\/[\w.-]+)\/raw\/(?<branch>[\w-]+)\/fotos)\/(?<id>[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\.jpg)?/g;
const ASSET_FILE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// As the author's page does: WIDEST and TALLEST in static/js/admin/photos.js.
const MAX_WIDTH = 1600;
const MAX_HEIGHT = 2000;

async function resizeImage(buffer) {
  return require('sharp')(buffer).rotate().resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: 'inside', withoutEnlargement: true })
    .jpeg({ mozjpeg: true, force: false }).toBuffer();
}

async function download(url, { fetch, resize }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const extension = EXTENSIONS[(response.headers.get('content-type') || '').split(';')[0].trim()];
  if (!response.ok || !extension) throw new Error(`HTTP ${response.status}, ${response.headers.get('content-type')}`);
  return { extension, buffer: await resize(Buffer.from(await response.arrayBuffer())) };
}

// The author's page made these small already. The resizer takes off a quarter more, and they go on without it.
async function downloadPrivate({ drafts, branch, id }, { fetch, token, resize }) {
  const response = await fetch(`https://api.github.com/repos/${drafts}/contents/fotos/${id}.jpg?ref=${branch}`, {
    headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  }).catch(() => ({ ok: false }));
  if (!response.ok) throw new FormError('No he podido leer una de las fotos. Quítala, vuelve a ponerla y publica otra vez.');
  const buffer = Buffer.from(await response.arrayBuffer());
  return { extension: 'jpg', buffer: await resize(buffer).catch(() => buffer) };
}

// Copies the images dragged into the form into static/images, resized, and
// points the post at the copies. An image that cannot be fetched or resized
// keeps its GitHub URL, so the post still publishes. A private one must arrive:
// nobody else could see it.
async function localizeImages(result, { fetch = globalThis.fetch, fs = require('fs'), resize = resizeImage, staticRoot = 'static', token = '', log = console.warn } = {}) {
  const slug = path.basename(result.filename, '.md');
  const folder = path.posix.join('images', result.section, slug);
  const directory = path.join(staticRoot, folder);
  const stored = new Map();
  if (fs.existsSync(directory)) {
    for (const name of fs.readdirSync(directory)) {
      if (ASSET_FILE.test(name)) stored.set(path.parse(name).name, name);
    }
  }

  const assets = new Map();
  for (const { 0: url, groups } of result.content.matchAll(ASSET_URL)) assets.set(url, groups);

  const local = new Map();
  for (const [url, asset] of assets) {
    const { id, drafts } = asset;
    if (!stored.has(id)) {
      try {
        const { extension, buffer } = await (drafts ? downloadPrivate(asset, { fetch, token, resize }) : download(url, { fetch, resize }));
        fs.mkdirSync(directory, { recursive: true });
        fs.writeFileSync(path.join(directory, `${id}.${extension}`), buffer);
        stored.set(id, `${id}.${extension}`);
      } catch (error) {
        if (drafts) throw error;
        log(`Image kept on GitHub: ${url} (${error.message})`);
        continue;
      }
    }
    local.set(url, path.posix.join(folder, stored.get(id)));
  }

  const ids = new Set([...assets.values()].map(({ id }) => id));
  for (const [id, name] of stored) {
    if (!ids.has(id) && !result.content.includes(`${folder}/${name}`)) fs.rmSync(path.join(directory, name));
  }

  let content = result.content;
  for (const [url, file] of local) {
    // The front matter names a path under static/; the text, an address of the site.
    content = content.replaceAll(` = "${url}"\n`, ` = "${file}"\n`).replaceAll(url, `/${file}`);
  }
  if (content !== result.content) fs.writeFileSync(result.filename, content);
  return { ...result, content };
}

module.exports = { localizeImages, resizeImage };
