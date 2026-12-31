/**
 * Content Creator - Parses GitHub issue forms and generates Zola markdown files
 */

const path = require('path');

// A mistake the author can fix in the form. Its message is shown in the issue.
class FormError extends Error {}

const FIELD_LABELS = {
  titulo: 'Título',
  descripcion: 'Descripción',
  categoria: 'Categoría',
  ubicacion: 'Ubicación',
  ano: 'Año',
  tipo_de_publicacion: 'Tipo de publicación',
  fuente: 'Fuente',
  url: 'URL',
  enlace: 'Enlace',
};

/**
 * Parse issue body from GitHub forms format
 * @param {string} body - Raw issue body text
 * @returns {Record<string, any>} Parsed key-value pairs
 */
function parseIssueBody(body) {
  if (typeof body !== 'string') throw new FormError('El formulario está vacío.');
  const sections = {};
  const normalized = body.replace(/\r\n/g, '\n');
  // Contenido is the final field in both long-form templates. Its headings
  // belong to the article, even when they have the same name as a form field.
  const contentHeading = /^### Contenido\n\n/m.exec(normalized);
  const envelope = contentHeading ? normalized.slice(0, contentHeading.index) : normalized;
  const regex = /^### (.+?)\n\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm;
  let match;
  while ((match = regex.exec(envelope)) !== null) {
    const key = match[1].trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_');
    if (Object.hasOwn(sections, key)) throw new FormError(`Campo repetido: ${match[1]}`);
    const value = match[2].trim();
    sections[key] = value === '_No response_' ? '' : value;
  }
  if (contentHeading) {
    const value = normalized.slice(contentHeading.index + contentHeading[0].length).trim();
    sections.contenido = value === '_No response_' ? '' : value;
  }
  return sections;
}

// JSON string escapes are valid in a TOML basic string. Serialize once, at
// the output boundary, so quotes, backslashes and control characters survive.
function tomlString(value) {
  return JSON.stringify(String(value ?? ''));
}

const CONTENT_DIRS = ['articulos', 'investigacion', 'trabajos', 'publicaciones'];

const POST = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/;
const frontMatter = text => POST.exec(text)?.[1] ?? '';

function findIssueFile(issueNumber, fs = require('fs'), root = 'content') {
  const marker = new RegExp(`^source_issue = ${issueNumber}$`, 'm');
  for (const dir of CONTENT_DIRS) {
    const folder = path.join(root, dir);
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder).sort()) {
      if (!name.endsWith('.md')) continue;
      const file = path.join(folder, name);
      if (marker.test(frontMatter(fs.readFileSync(file, 'utf8')))) return file;
    }
  }
  return null;
}

// The author's page names the post an issue is about, so posts that no form made can be corrected too.
const NAMED_FILE = new RegExp(`^<!-- archivo: ((?:${CONTENT_DIRS.join('|')})/\\d{4}-\\d{2}-\\d{2}-[\\w-]+\\.md) `);
const namedFile = body => NAMED_FILE.exec(body || '')?.[1] ?? null;

const isWithdrawal = body => /^<!-- archivo: .* -->\s+Retirado de la web\.\s*$/.test(body || '');

function findPost({ issueNumber, file }, fs, root) {
  const named = file && path.join(root, file);
  return (issueNumber && findIssueFile(issueNumber, fs, root)) || (named && fs.existsSync(named) ? named : null);
}

const ENTRY = /^(\w+)[ \t]*=[ \t]*(?:\[(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'[^']*'|#[^\n]*|[^\]"'#])*\]|.*)$/gm;
function readParts(text) {
  const [, front, body] = POST.exec(text);
  const links = /^\[\[[\s\S]*/m.exec(front)?.[0] ?? '';
  const [top, extra = ''] = front.slice(0, front.length - links.length).split(/^\[extra\]$/m);
  const entries = part => [...part.matchAll(ENTRY)].map(([raw, key]) => [key, raw]);
  return { top: entries(top), extra: entries(extra), links, body };
}
const writeEntries = entries => entries.map(([, raw]) => `${raw}\n`).join('');
const writePost = (top, extra, links, body) => `+++\n${top}[extra]\n${extra}${links && `\n${links.trim()}\n`}+++\n${body}`;

// The form rewrites what it knows: what it has written now, and what it may leave empty (`optional`), which takes it off the
// post. The rest (aliases, a video, the name of a link) stays as it was.
function keepUnknown(before, { content, optional = [] }) {
  const old = readParts(before);
  const now = readParts(content);
  const known = new Set(['draft', ...optional, ...[...now.top, ...now.extra].map(([key]) => key)]);
  const kept = part => writeEntries(old[part].filter(([key]) => !known.has(key)));
  const url = links => /^url = .*$/m.exec(links)?.[0];
  const links = known.has('links') && url(old.links) !== url(now.links) ? now.links : old.links;
  return writePost(`${writeEntries(now.top)}\n${kept('top')}`, writeEntries(now.extra) + kept('extra'), links, now.body || old.body);
}

// Address of a post. Zola drops the date that starts its file name.
const contentPath = filename => `${path.basename(path.dirname(filename))}/${path.basename(filename, '.md').replace(/^\d{4}-\d{2}-\d{2}-/, '')}/`;

// An edited issue rewrites the file it created. The filename stays, so the
// public URL survives a new title or date.
function saveContent(result, fs = require('fs'), root = 'content') {
  const existing = findPost(result, fs, root);
  if (existing) {
    if (path.basename(path.dirname(existing)) !== result.contentType) {
      throw new Error(`Issue #${result.issueNumber} already owns ${existing}, which is not in ${result.contentType}.`);
    }
    const content = keepUnknown(fs.readFileSync(existing, 'utf8'), result);
    fs.writeFileSync(existing, content);
    return { ...result, filename: existing, content, updated: true };
  }
  if (result.published) {
    throw new FormError('Este contenido se publicó antes de que el formulario permitiera editar, o su archivo se borró. Edita el archivo en la carpeta content/ (ver GUIA.md).');
  }
  const filename = path.join(root, result.file ?? path.relative('content', result.filename));
  try {
    fs.writeFileSync(filename, result.content, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new FormError('Ya existe contenido con este título y fecha. Edita el existente o cambia el título o la fecha.');
    }
    throw error;
  }
  return { ...result, filename, updated: false };
}

// Zola leaves drafts out of the site. The file stays, so the post can come back as it was.
function withdrawContent(body, issueNumber, fs = require('fs'), root = 'content') {
  const existing = findPost({ issueNumber, file: namedFile(body) }, fs, root);
  if (!existing) throw new FormError('No encuentro en la web el texto que quieres retirar.');
  const text = fs.readFileSync(existing, 'utf8');
  const { top, extra, links, body: article } = readParts(text);
  const without = (entries, name) => writeEntries(entries.filter(([key]) => key !== name));
  fs.writeFileSync(existing, writePost(`${without(top, 'draft')}draft = true\n\n`, `source_issue = ${issueNumber}\n${without(extra, 'source_issue')}`, links, article));
  return existing;
}

/**
 * Create URL-friendly slug from text
 * @param {string} text - Input text
 * @returns {string} URL slug
 */
function slugify(text) {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Extract image URL from markdown image or direct URL
 * @param {string} text - Text containing image
 * @returns {string} Extracted URL or empty string
 */
function extractImageUrl(text) {
  if (!text) return '';
  const imgMatch = text.match(/!\[.*?\]\((.*?)\)/);
  if (imgMatch) return imgMatch[1].trim().replace(/^\/(?=images\/)/, '');
  const urlMatch = text.match(/(https?:\/\/[^\s"'<>]+)/);
  if (urlMatch) return urlMatch[1].replace(/[)\]"']+$/, '').trim();
  return '';
}

/**
 * Clean description: remove images and normalize whitespace
 * @param {string} text - Raw description text
 * @returns {string} Cleaned description
 */
function cleanDescription(text) {
  if (!text) return '';
  return text
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Format date to YYYY-MM-DD with zero-padded month/day
 * @param {string} dateStr - Date string in YYYY-M-D or D/M/YYYY format
 * @returns {string|null} Formatted date or null
 */
function formatDate(dateStr) {
  if (!dateStr) return null;
  const spanish = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(dateStr.trim());
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(spanish ? `${spanish[3]}-${spanish[2]}-${spanish[1]}` : dateStr.trim());
  if (!match || Number(match[1]) < 1) return null;
  const date = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

// Zola runs what is between these marks when it builds the site, so only the three pieces of the posts may use them.
const MARK = /\{[{%#]/g;
const PIECE = /\{% <(?:media align="(?:left|right)"|gallery(?: id="[\w-]+")?)> %\}|\{% <\/(?:media|gallery)> %\}|\{\{ <youtube id="[\w-]+" \/> \}\}/y;
const TAGS = 'a|b|blockquote|br|code|div|em|figcaption|figure|h2|h3|h4|hr|i|img|li|ol|p|pre|s|small|span|strong|sub|sup|table|tbody|td|th|thead|tr|u|ul';
const HTML = new RegExp(`^<(?:/(?:${TAGS})\\s*|(?:${TAGS})(?:\\s+(?:align|alt|height|href|src|title|width)="[^"]*")*\\s*/?|!--.*--|https?://\\S*|[\\w.+-]+@[\\w.-]+)>$`, 'is');
// A letter or a colon written as a code hides an address that runs: java&#115;cript: or javascript\:
const plain = text => text.replace(/\\(?=[!-/:-@[-`{-~])/g, '').replace(/&#(x[\da-f]+|\d+);?/gi, (_, code) => String.fromCodePoint(Math.min(Number(code.replace(/^x/i, '0x')), 0x10ffff))).replace(/&(?:colon|tab|newline);/gi, name => (/colon/i.test(name) ? ':' : ''));
// `data:` counts only as the address of a link: a letter may end with "Posdata: gracias".
const PROGRAM = /(?:java|vb)script:|(?<=(?:\]\(|\]:|="|=')<?|<)data:(?!image\/)/i;

// A post is text, never a program: the author's page gives this right to whoever has his password.
function onlyText(content) {
  let text = content.replace(/\\</g, '&lt;');
  const refuse = code => { throw new FormError(`El texto contiene código que no se puede publicar: ${code.split('\n')[0].slice(0, 40)}`); };
  const program = PROGRAM.exec(plain(text).replace(/[\u0000-\u0020]/g, ''));
  if (program) refuse(program[0]);
  let markup = text;
  for (const { index } of text.matchAll(MARK)) {
    PIECE.lastIndex = index;
    const [piece] = PIECE.exec(text) ?? refuse(text.slice(index));
    markup = markup.slice(0, index) + ' '.repeat(piece.length) + markup.slice(index + piece.length);
  }
  // Each one ends at the next sign, so none hides inside another. One that is not closed is a sign in the text, as in a<b.
  for (const { 0: tag, index } of [...markup.matchAll(/<[a-z!/?][^<>]*>?/gi)].reverse()) {
    if (!tag.endsWith('>')) text = `${text.slice(0, index)}&lt;${text.slice(index + 1)}`;
    else if (!HTML.test(tag)) refuse(tag);
  }
  return text;
}

/**
 * Generate content for articulos
 */
function generateArticulo(data, date) {
  const slug = slugify(data.titulo);
  const filename = `content/articulos/${date}-${slug}.md`;
  const imageUrl = extractImageUrl(data.imagen_destacada);

  const content = `+++
title = ${tomlString(data.titulo)}
description = ${tomlString(cleanDescription(data.descripcion))}
date = ${date}

[extra]
category = ${tomlString(data.categoria)}
image = ${tomlString(imageUrl)}
+++

${data.contenido || ''}
`;

  return { filename, content, contentType: 'articulos' };
}

/**
 * Generate content for investigacion
 */
function generateInvestigacion(data, date) {
  const slug = slugify(data.titulo);
  const filename = `content/investigacion/${date}-${slug}.md`;

  const optional = { year: data.ano, original_title: data.titulo_original, coauthors: data.coautores };
  const extraFields = Object.entries({ category: data.tipo_de_publicacion, ...optional })
    .filter(([, value]) => value).map(([key, value]) => `${key} = ${tomlString(value)}`).join('\n');

  let links = '';
  if (data.enlace) {
    links = `
[[extra.links]]
name = "ResearchGate"
url = ${tomlString(data.enlace)}`;
  }

  const content = `+++
title = ${tomlString(data.titulo)}
description = ${tomlString(cleanDescription(data.descripcion))}
date = ${date}

[extra]
${extraFields}${links}
+++
`;

  return { filename, content, contentType: 'investigacion', optional: [...Object.keys(optional), 'links'] };
}

/**
 * Generate content for trabajos
 */
function generateTrabajo(data, date) {
  const slug = slugify(data.titulo);
  const filename = `content/trabajos/${date}-${slug}.md`;
  const imageUrl = extractImageUrl(data.imagen_destacada);

  const content = `+++
title = ${tomlString(data.titulo)}
description = ${tomlString(cleanDescription(data.descripcion))}
date = ${date}

[extra]
category = ${tomlString(data.categoria)}
location = ${tomlString(data.ubicacion)}
year = ${tomlString(data.ano)}
image = ${tomlString(imageUrl)}
+++

${data.contenido || ''}
`;

  return { filename, content, contentType: 'trabajos' };
}

/**
 * Generate content for publicaciones
 */
function generatePublicacion(data, date) {
  const slug = slugify(data.titulo);
  const filename = `content/publicaciones/${date}-${slug}.md`;

  const content = `+++
title = ${tomlString(data.titulo)}
description = ${tomlString(cleanDescription(data.descripcion))}
date = ${date}

[extra]
source = ${tomlString(data.fuente)}
url = ${tomlString(data.url)}
+++
`;

  return { filename, content, contentType: 'publicaciones' };
}

/**
 * Main function to create content from issue
 * @param {string} body - Issue body
 * @param {string[]} labels - Issue labels
 */
function createContent(body, labels, { defaultDate = undefined, issueNumber = undefined, published = false } = {}) {
  const types = {
    'nuevo-articulo': ['categoria'],
    'nuevo-trabajo': ['categoria', 'ubicacion', 'ano'],
    'nueva-investigacion': ['tipo_de_publicacion'],
    'nueva-publicacion': ['fuente', 'url'],
  };
  const selected = labels.filter(label => Object.hasOwn(types, label));
  if (selected.length !== 1) throw new Error('Unknown content type: selecciona un único tipo de contenido.');
  const data = parseIssueBody(body);
  for (const field of ['titulo', 'descripcion', ...types[selected[0]]]) {
    if (!data[field]?.trim()) throw new FormError(`Falta un campo obligatorio: ${FIELD_LABELS[field]}`);
  }
  if (!slugify(data.titulo)) throw new FormError('El título debe contener letras o números.');
  if (!cleanDescription(data.descripcion)) throw new FormError('La descripción debe contener texto.');
  const today = defaultDate || new Date().toISOString().split('T')[0];
  const date = data.fecha ? formatDate(data.fecha) : today;
  if (!date) throw new FormError('Fecha no válida. Usa día/mes/año, por ejemplo 31/12/2026.');
  for (const field of ['enlace', 'url']) {
    if (data[field]) {
      let url;
      try { url = new URL(data[field]); } catch { /* rejected below */ }
      if (!url || !['https:', 'http:'].includes(url.protocol)) throw new FormError(`URL no válida: ${FIELD_LABELS[field]}`);
    }
  }

  if (data.contenido) data.contenido = onlyText(data.contenido);

  let result;

  if (labels.includes('nuevo-articulo')) {
    result = generateArticulo(data, date);
  } else if (labels.includes('nueva-investigacion')) {
    result = generateInvestigacion(data, date);
  } else if (labels.includes('nuevo-trabajo')) {
    result = generateTrabajo(data, date);
  } else if (labels.includes('nueva-publicacion')) {
    result = generatePublicacion(data, date);
  } else {
    throw new Error('Unknown content type');
  }

  if (issueNumber) {
    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) throw new Error('Invalid issue number');
    result.content = result.content.replace('[extra]\n', `[extra]\nsource_issue = ${issueNumber}\n`);
  }
  return { ...result, title: data.titulo, issueNumber, published, file: namedFile(body) };
}

module.exports = {
  FormError,
  contentPath,
  isWithdrawal,
  withdrawContent,
  findIssueFile,
  parseIssueBody,
  tomlString,
  saveContent,
  slugify,
  extractImageUrl,
  cleanDescription,
  formatDate,
  generateArticulo,
  generateInvestigacion,
  generateTrabajo,
  generatePublicacion,
  createContent,
};
