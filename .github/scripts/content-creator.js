// Turns what the author sends from the panel into the file of a post. folio.json says what each kind of text asks for.
const path = require('path');
const { TOP, loadFolio } = require('./folio');
const { keepsDates } = require('./site');

// A mistake the author can fix. The panel shows its message.
class FormError extends Error {}

const KINDS = loadFolio(process.env.FOLIO_ROOT).kinds;
const SECTIONS = Object.values(KINDS).map(({ section }) => section);

// JSON string escapes are valid in TOML, so quotes, backslashes and control characters survive.
const tomlString = value => JSON.stringify(String(value));

const POST = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/;
const frontMatter = text => POST.exec(text)?.[1] ?? '';

function findIssueFile(issueNumber, fs = require('fs'), root = 'content') {
  const marker = new RegExp(`^source_issue = ${issueNumber}$`, 'm');
  for (const { section } of Object.values(KINDS)) {
    const folder = path.join(root, section);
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
const NAMED_FILE = new RegExp(`^<!-- archivo: ((?:${SECTIONS.join('|')})/\\d{4}-\\d{2}-\\d{2}-[\\w-]+\\.md) `);
const namedFile = body => NAMED_FILE.exec(body || '')?.[1] ?? null;

const isDeletion = body => /^<!-- archivo: .* -->\s+Borrado\.\s*$/.test(body || '');
const isDraft = body => /^<!-- archivo: \S+ tipo: \w+ enviado: \S+ borrador -->/.test(body || '');
const isHidden = text => /^draft = true$/m.test(frontMatter(text));

const isWithdrawal = body => /^<!-- archivo: .* -->\s+Retirado de la web\.\s*$/.test(body || '');

// An issue that was just opened owns no post, unless this same run has made it before. In a site that changed repository, an
// old post may have its number: it loses it, or the next correction would be written there.
function findPost({ issueNumber, file, filename = '', isNew = false }, fs, root) {
  const kept = name => (name && fs.existsSync(name) ? name : null);
  const named = kept(file && path.join(root, file));
  const numbered = issueNumber && findIssueFile(issueNumber, fs, root);
  if (!isNew) return numbered || named;
  const made = filename && path.join(root, path.relative('content', filename));
  if (numbered === made) return made;
  if (numbered && numbered !== named) fs.writeFileSync(numbered, fs.readFileSync(numbered, 'utf8').replace(new RegExp(`^source_issue = ${issueNumber}\\n`, 'm'), ''));
  return named;
}

const ENTRY = /^(\w+)[ \t]*=[ \t]*(?:\[(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'[^']*'|#[^\n]*|[^\]"'#])*\]|.*)$/gm;
// The tables that the panel knows nothing of (`links`, [taxonomies], [extra.seo]) go at the end, as they were.
const TABLE = /^(?=\[{1,2}[\w."-]+\]{1,2}[ \t]*(?:#.*)?$)/m;
const EXTRA = /^\[extra\].*\n?/;
function readParts(text) {
  const [, front, body] = POST.exec(text);
  const [top, ...tables] = `${front}\n`.split(TABLE);
  const extra = tables.find(table => EXTRA.test(table))?.replace(EXTRA, '') ?? '';
  const links = tables.filter(table => !EXTRA.test(table)).join('');
  const entries = part => [...part.matchAll(ENTRY)].map(([raw, key]) => [key, raw]);
  return { top: entries(top), extra: entries(extra), links, body };
}
const writeEntries = entries => entries.map(([, raw]) => `${raw}\n`).join('');
const writePost = (top, extra, links, body) => `+++\n${top}[extra]\n${extra}${links && `\n${links.trim()}\n`}+++\n${body}`;

const makeTitle = (titleFrom, values) => titleFrom.map(id => values[id]).filter(Boolean).join(', ');
function readValue(raw) {
  const text = raw.replace(/^\w+[ \t]*=[ \t]*/, '').trim();
  try { return JSON.parse(text); } catch { return text.replace(/^'|'$/g, ''); }
}

// The form rewrites what it knows: what it has written now, and what it may leave empty (`optional`), which takes it off the
// post. The rest (aliases, a video, the name of a link) stays as it was.
function keepUnknown(before, { content, optional = [], titleFrom = undefined }) {
  const old = readParts(before);
  const now = readParts(content);
  if (titleFrom) {
    // A title or a summary that somebody wrote by hand stays. One that came from the fields follows them.
    const values = Object.fromEntries([...old.top, ...old.extra].map(([key, raw]) => [key, readValue(raw)]));
    const made = makeTitle(titleFrom, values);
    now.top = now.top.map(([key, raw]) => {
      const written = ['title', 'description'].includes(key) && values[key] && values[key] !== made;
      return written ? old.top.find(([name]) => name === key) : [key, raw];
    });
  }
  const known = new Set(['draft', 'unpublished', 'undated', ...optional, ...[...now.top, ...now.extra].map(([key]) => key)]);
  const kept = part => writeEntries(old[part].filter(([key]) => !known.has(key)));
  return writePost(`${writeEntries(now.top)}\n${kept('top')}`, writeEntries(now.extra) + kept('extra'), old.links, now.body || old.body);
}

// Address of a post.
const withoutDate = name => name.replace(/^\d{4}-\d{2}-\d{2}-/, '');
function contentPath(filename, keepDates = keepsDates(process.env.FOLIO_ROOT || path.join(__dirname, '../..'))) {
  const name = path.basename(filename, '.md');
  return `${path.basename(path.dirname(filename))}/${keepDates ? name : withoutDate(name)}/`;
}

// What a draft says of itself under [extra]: it was never on the web, or its author has not chosen a date.
const hasMark = (text, mark) => new RegExp(`^${mark} = true$`, 'm').test(frontMatter(text));
const withoutMark = (text, mark) => text.replace(new RegExp(`^${mark} = true\\n`, 'm'), '');
function isUndated({ body, number }, fs = require('fs'), root = 'content') {
  const existing = findPost({ issueNumber: number, file: namedFile(body) }, fs, root);
  return Boolean(existing) && hasMark(fs.readFileSync(existing, 'utf8'), 'undated');
}

// Two posts with one address stop the whole build. `own` is the file that this text leaves.
function refuseTaken(filename, { title }, fs, own = '') {
  const folder = path.dirname(filename);
  const others = fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => name.endsWith('.md') && ![path.basename(own), own ? '' : path.basename(filename)].includes(name)) : [];
  if (others.some(name => contentPath(path.join(folder, name)) === contentPath(filename))) {
    throw new FormError(`Ya hay otro texto que se llama "${title}". Cámbialo un poco para distinguirlos.`);
  }
}

// An edited issue rewrites the file it created. The filename stays, so the
// public URL survives a new title or date.
function saveContent(result, fs = require('fs'), root = 'content') {
  const existing = findPost(result, fs, root);
  if (existing) {
    if (path.basename(path.dirname(existing)) !== result.section) {
      throw new Error(`Issue #${result.issueNumber} already owns ${existing}, which is not in ${result.section}.`);
    }
    const before = fs.readFileSync(existing, 'utf8');
    if (result.draft && !isHidden(before)) throw new FormError('Este texto ya está en la web. Publica los cambios, o quítalo de la web antes de guardarlo como borrador.');
    // Nobody has the address of a text that was never on the web, so its file follows its title and its date.
    const isUnseen = hasMark(before, 'unpublished');
    const content = keepUnknown(before, isUnseen ? result : { ...result, content: withoutMark(result.content, 'unpublished') });
    const filename = isUnseen ? path.join(root, path.relative('content', result.filename)) : existing;
    if (filename !== existing) {
      refuseTaken(filename, result, fs, existing);
      fs.rmSync(existing);
    }
    fs.writeFileSync(filename, content);
    return { ...result, filename, content, updated: true };
  }
  if (result.file) {
    throw new FormError('No encuentro en la web el texto que quieres corregir.');
  }
  const filename = path.join(root, result.file ?? path.relative('content', result.filename));
  refuseTaken(filename, result, fs);
  try {
    fs.writeFileSync(filename, result.content, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new FormError('Ya existe contenido con este título y fecha. Puede que este texto ya se haya publicado: recarga la página y míralo en Publicado. Si es otro, cambia el título o la fecha.');
    }
    throw error;
  }
  return { ...result, filename, updated: false };
}

// Zola leaves drafts out of the site. The file stays, so the post can come back as it was.
function withdrawContent(body, issueNumber, fs = require('fs'), root = 'content', isNew = false) {
  const existing = findPost({ issueNumber, file: namedFile(body), isNew }, fs, root);
  if (!existing) throw new FormError('No encuentro en la web el texto que quieres retirar.');
  const text = fs.readFileSync(existing, 'utf8');
  const { top, extra, links, body: article } = readParts(text);
  const without = (entries, name) => writeEntries(entries.filter(([key]) => key !== name));
  fs.writeFileSync(existing, writePost(`${without(top, 'draft')}draft = true\n\n`, `source_issue = ${issueNumber}\n${without(extra, 'source_issue')}`, links, article));
  return existing;
}

// Only a draft: what readers can see is taken off first. One that somebody deleted by hand is deleted.
function deleteDraft(body, issueNumber, fs = require('fs'), root = 'content', isNew = false) {
  const existing = findPost({ issueNumber, file: namedFile(body), isNew }, fs, root);
  if (!existing) return null;
  if (!isHidden(fs.readFileSync(existing, 'utf8'))) throw new FormError('Este texto está en la web. Quítalo de la web antes de borrarlo.');
  fs.rmSync(existing);
  return existing;
}

const slugify = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 80).replace(/-+$/, '');

function readDate(text) {
  const parsed = new Date(`${text}T00:00:00Z`);
  return /^(?:19|20|21)\d\d-\d\d-\d\d$/.test(text) && Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(text) ? text : null;
}

// Zola runs what is between these marks when it builds the site, so only the three pieces of the posts may use them.
const MARK = /\{[{%#]/g;
const PIECE = /\{% <(?:media align="(?:left|right)"|gallery(?: id="[\w-]+")?)> %\}|\{% <\/(?:media|gallery)> %\}|\{\{ <youtube id="[\w-]+" \/> \}\}/y;
const TAGS = 'a|b|blockquote|br|code|div|em|figcaption|figure|h2|h3|h4|hr|i|img|li|ol|p|pre|s|small|span|strong|sub|sup|table|tbody|td|th|thead|tr|u|ul';
const HTML = new RegExp(`^<(?:/(?:${TAGS})\\s*|(?:${TAGS})(?:\\s+(?:align|alt|height|href|src|title|width)="[^"]*")*\\s*/?|!--.*--|https?://\\S*|[\\w.+-]+@[\\w.-]+)>$`, 'is');

// A letter or a colon written as a code, or after a backslash, hides an address that runs: java&#115;cript\:
const plain = text => text.replace(/\\(?=[!-/:-@[-`{-~])/g, '').replace(/&#(x[\da-f]+|\d+);?/gi, (_, code) => String.fromCodePoint(Math.min(Number(code.replace(/^x/i, '0x')), 0x10ffff))).replace(/&(?:colon|tab|newline);/gi, name => (/colon/i.test(name) ? ':' : ''));
// `data:` only counts where an address goes: "Posdata: gracias" is a text.
const PROGRAM = /(?:java|vb)script:|(?<=(?:\]\(|\]:|=["'])<?|<)data:(?!image\/)/i;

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
  // Each line of a gallery becomes the address of a photo.
  for (const [, photos] of text.matchAll(/\{% <gallery[^>]*> %\}([\s\S]*?)\{% <\/gallery> %\}/g)) {
    const odd = photos.split('\n').find(line => /["'<>`]/.test(line));
    if (odd) refuse(odd.trim());
  }
  // Each one ends at the next sign, so none hides inside another. One that is not closed is a sign in the text, as in a<b.
  for (const { 0: tag, index } of [...markup.matchAll(/<[a-z!/?][^<>]*>?/gi)].reverse()) {
    if (!tag.endsWith('>')) text = `${text.slice(0, index)}&lt;${text.slice(index + 1)}`;
    else if (!HTML.test(tag)) refuse(tag);
  }
  return text;
}

// TOML admits none of these in a value, and some pasted texts bring one.
const CONTROL = /[\u0000-\u001f\u007f]/g;
// First line: the post it is about, its kind and the moment. Then each field under its id, with the content last.
const HEADER = /^<!-- archivo: \S+ tipo: (\w+) enviado: .*-->\n/;
function readBody(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n');
  const kind = HEADER.exec(text)?.[1];
  if (!kind || !Object.hasOwn(KINDS, kind)) throw new FormError('La web no conoce este tipo de texto.');
  const [, envelope, content = ''] = /^([\s\S]*?)(?:^### content\n\n([\s\S]*))?$(?![\s\S])/m.exec(text);
  /** @type {Record<string, string>} */
  const values = { content: content.trim() };
  for (const [, id, value] of envelope.matchAll(/^### (\w+)\n\n(.*)$/gm)) values[id] ??= value.replace(CONTROL, '').trim();
  return { kind, values };
}

const isAddress = text => { try { return ['https:', 'http:'].includes(new URL(text).protocol); } catch { return false; } };

function createContent(body, { defaultDate = undefined, issueNumber = undefined } = {}) {
  const { kind, values } = readBody(body);
  const { section, fields, title_from: titleFrom } = KINDS[kind];
  const file = namedFile(body);
  const draft = isDraft(body);
  if (file && path.dirname(file) !== section) throw new FormError('Un texto publicado no puede cambiar de tipo.');
  for (const { id, label, type, required, options } of fields) {
    const value = values[id] ?? '';
    // A draft may be half written. Its title is checked below, and an event has no day to assume.
    if (required && !value && (!draft || id === 'date')) throw new FormError(`Falta un campo obligatorio: ${label}`);
    if (!value) continue;
    if (options && !options.includes(value)) throw new FormError(`${label}: elige una de las opciones.`);
    if (type === 'date' && !readDate(value)) throw new FormError(`${label}: la fecha no es válida.`);
    if (type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new FormError(`${label}: la hora no es válida. Escríbela como 21:30.`);
    if (type === 'number' && !/^\d+(\.\d{1,2})?$/.test(value)) throw new FormError(`${label}: escribe solo un número, como 12 o 12.50.`);
    if (type === 'url' && !isAddress(value)) throw new FormError(`${label}: la dirección debe empezar por https://`);
    if (type === 'image' && !isAddress(value) && !/^images\/(?:[\w-]+\/)*[\w.-]+$/.test(value)) throw new FormError(`${label}: no reconozco esa foto.`);
  }
  if (titleFrom) values.title = makeTitle(titleFrom, values);
  // A draft shows that its summary is not written yet.
  values.description ||= draft && !titleFrom ? '' : values.title;
  if (!slugify(values.title)) throw new FormError('El título debe contener letras o números.');
  const date = readDate(values.date || defaultDate || new Date().toISOString().slice(0, 10));
  if (!date) throw new FormError('La fecha no es válida.');
  if (issueNumber !== undefined && !(Number.isSafeInteger(issueNumber) && issueNumber > 0)) throw new Error('Invalid issue number');

  const extra = fields.map(({ id }) => id).filter(id => ![...TOP, 'content'].includes(id));
  const lines = [
    `title = ${tomlString(values.title)}`, `description = ${tomlString(values.description)}`, `date = ${date}`, ...(draft ? ['draft = true'] : []), '', '[extra]',
    ...(issueNumber ? [`source_issue = ${issueNumber}`] : []),
    ...(draft ? ['unpublished = true'] : []), ...(draft && !values.date ? ['undated = true'] : []),
    ...extra.filter(id => values[id]).map(id => `${id} = ${tomlString(values[id])}`),
  ];
  const text = values.content && `\n${onlyText(values.content)}\n`;
  // An empty field leaves the post, so every one it may leave empty is named.
  return { filename: `content/${section}/${date}-${slugify(values.title)}.md`, content: `+++\n${lines.join('\n')}\n+++\n${text}`, section, optional: extra, titleFrom, draft, title: values.title, issueNumber, file };
}

module.exports = { FormError, contentPath, createContent, deleteDraft, isDeletion, isUndated, isWithdrawal, saveContent, slugify, withdrawContent };
