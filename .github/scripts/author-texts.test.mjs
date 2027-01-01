// What the author's page reads from the site and sends to it. Run by `npm test`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import folio from './folio.js';
import creator from './content-creator.js';
import status from './publication-status.js';
import { parse, schema, serialize } from '../../static/js/admin/markdown.js';
import { answer, issueBody, kindOf, readPost, stateOf, withdrawalBody } from '../../static/js/admin/texts.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
// Posts of its own: the ones of the site change, and its kinds too.
const here = fileURLToPath(new URL('./test/', import.meta.url));
const { kinds: KINDS } = folio.loadFolio(process.env.FOLIO_ROOT);
const sections = Object.values(KINDS).map(({ section }) => section);

function sandbox(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'texts-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const section of sections) fs.cpSync(path.join(here, 'content', section), path.join(folder, section), { recursive: true });
  return folder;
}

const posts = sections.flatMap(section => fs.readdirSync(path.join(here, 'content', section))
  .filter(name => /^\d{4}-/.test(name)).map(name => `${section}/${name}`));
const send = (body, issueNumber, folder) => creator.saveContent(creator.createContent(body, { issueNumber, defaultDate: '2030-01-01' }), fs, folder);
const lines = front => front.split('\n').filter(Boolean).map(line => line.replace(/^category = .*/, category => category.toLowerCase()));
// Spaces that Markdown does not show.
const seen = body => body.replace(/[ \t]+\n/g, '\n').replace(/\n\n(?=\{% <\/media)/g, '\n').replace(/([^\n])\n(?=[^\n{!<-])/g, '$1 ').trim();
const split = text => /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(text).slice(1);

test('opening a published post and sending it untouched changes nothing', t => {
  const folder = sandbox(t);
  assert.ok(posts.length >= 4);
  posts.forEach((file, index) => {
    const kind = kindOf(KINDS, file);
    const before = fs.readFileSync(path.join(here, 'content', file), 'utf8');
    const form = KINDS[kind].fields;
    const fields = readPost(form, before);
    if ('content' in fields) fields.content = serialize(parse(fields.content));
    send(issueBody(form, { fields, file, kind }, '2030-01-01T00:00:00Z'), 900 + index, folder);
    const [oldFront, oldBody] = split(before);
    const [front, body] = split(fs.readFileSync(path.join(folder, file), 'utf8'));
    assert.deepEqual(new Set(lines(front)), new Set([...lines(oldFront), `source_issue = ${900 + index}`]), file);
    assert.equal(seen(body), seen(oldBody), file);
  });
  assert.equal(fs.readdirSync(folder, { recursive: true }).filter(name => /\d{4}-.*\.md$/.test(name)).length, posts.length, 'no post is written twice');
});

test('a withdrawn post leaves the site and comes back as it was', t => {
  const folder = sandbox(t);
  const file = posts.find(name => name.startsWith('articulos/'));
  const kind = 'articulo';
  const form = KINDS[kind].fields;
  const before = fs.readFileSync(path.join(folder, file), 'utf8');
  const body = withdrawalBody({ file, kind }, '2030-01-01T00:00:00Z');
  assert.equal(creator.isWithdrawal(body), true);
  assert.equal(creator.isWithdrawal(issueBody(form, { fields: { content: 'Retirado de la web.' }, file, kind }, 'x')), false);
  creator.withdrawContent(body, 77, fs, folder);
  assert.match(split(fs.readFileSync(path.join(folder, file), 'utf8'))[0], /^draft = true$/m);
  send(issueBody(form, { fields: readPost(form, before), file, kind }, 'later'), 77, folder);
  const [front, article] = split(fs.readFileSync(path.join(folder, file), 'utf8'));
  assert.deepEqual(new Set(lines(front)), new Set([...lines(split(before)[0]), 'source_issue = 77']));
  assert.equal(article.trim(), split(before)[1].trim());
});

test('what he types comes back as he typed it, and Zola finds nothing to run in it', () => {
  const { nodes } = schema;
  const typed = ['a * b _c_ [x] <b>', '1. uno', '1) uno', '# no', '{{ x }} y {% z %} {#a}', '- guion', '+ más', '3 < 5 & 7', '&copy; &amp;', '> cita', '**no** es *nada* ~~x~~', '[^1]', '| a | b |', '---', '==='];
  for (const text of typed) {
    for (const type of [nodes.paragraph, nodes.heading]) {
      const markdown = serialize(nodes.doc.create(null, type.create(null, schema.text(text))));
      assert.equal(parse(markdown).firstChild.type.name, type.name, text);
      assert.equal(parse(markdown).textContent, text);
      assert.doesNotMatch(markdown, /\{/);
    }
    const twoLines = nodes.paragraph.create(null, [schema.text('Antes'), nodes.hard_break.create(), schema.text(text)]);
    assert.ok(parse(serialize(nodes.doc.create(null, twoLines))).firstChild.eq(twoLines), text);
  }
  const link = schema.text('aquí', [schema.marks.link.create({ href: 'https://example.com/{{a}}?b=(c)' })]);
  const photo = nodes.photo.create({ src: '/images/a.jpg', alt: 'Una {{ llave }} [y] &copy;' });
  const markdown = serialize(nodes.doc.create(null, [nodes.paragraph.create(null, link), photo]));
  assert.doesNotMatch(markdown, /\{/);
  assert.equal(parse(markdown).lastChild.attrs.alt, photo.attrs.alt);
});

test('what the page cannot edit goes back untouched', () => {
  const kept = [
    '<div class="x">\nalgo\n</div>', '{{ <youtube id="abc" /> }}', '| a | b |\n|---|---|\n| 1 | 2 |', '#### Cuarto nivel', 'Nota[^1]\n\n[^1]: Al pie.',
    '1. uno\n   - dentro\n2. dos', '- uno\n\n  segundo párrafo\n- dos', '> cita\n>\n> - lista', '- [ ] pendiente', '## Título {#ancla}', 'Un ~~tachado~~ aquí.',
    'Una ![foto](/images/a.jpg) en medio.', '```\ncódigo\n```', '{% <media align="left"> %}\n![](/a.jpg)\n\n| a |\n|---|\n| 1 |\n{% </media> %}',
  ];
  for (const text of kept) {
    assert.equal(serialize(parse(`Antes.\n\n${text}\n\nDespués.`)), `Antes.\n\n${text}\n\nDespués.`);
    assert.equal(parse(`Antes.\n\n${text}\n\nDespués.`).firstChild.type.name, 'paragraph', 'the rest can still be edited');
  }
});

test('says where a text is in its life', () => {
  const sent = { action: 'publish', at: new Date().toISOString(), changed: 'then' };
  const after = (state, changed = 'then') => ({ sent, result: { state }, changed });
  for (const [state, text, onSite] of [
    ['draft', { changed: 'now' }, false],
    ['edited', { changed: 'now' }, true],
    ['publishing', { sent }, true],
    ['withdrawing', { sent: { ...sent, action: 'withdraw' } }, true],
    ['slow', { sent: { ...sent, action: 'withdraw', at: '2020-01-01T00:00:00Z' } }, true],
    ['published', after('publicado'), true],
    ['updating', { sent: { ...sent, again: true } }, true],
    ['updated', { ...after('publicado'), sent: { ...sent, again: true } }, true],
    ['edited', after('publicado', 'now'), true],
    ['withdrawn', after('retirado', 'now'), false],
    ['rejected', after('error', 'now'), true],
    ['failed', after('fallo'), false],
  ]) assert.equal(stateOf(text, onSite), state);
});

test('the page names every module it is made of', () => {
  const [, named] = /set modules = (\[.+\])/.exec(fs.readFileSync(path.join(root, 'templates/admin.html'), 'utf8'));
  const files = fs.readdirSync(path.join(root, 'static/js/admin')).filter(name => name !== 'page.js').map(name => `admin/${path.parse(name).name}`);
  assert.deepEqual(JSON.parse(named), [...files.sort(), 'vendor/prosemirror']);
});

test('only the site itself says that a text is published', () => {
  const runUrl = 'https://github.com/casa/web/actions/runs/1';
  const published = pageUrl => status.publicationStatus({ deployed: true, pageUrl, runUrl }).body;
  const read = (body, login = 'github-actions[bot]') => answer([{ user: { login }, created_at: '2030-01-01T00:00:00Z', body }], 'https://site.example');
  assert.equal(read(published('https://site.example/articulos/a/')).link, 'https://site.example/articulos/a/');
  assert.equal(read(published('https://site.example/articulos/a/'), 'someone'), null);
  assert.equal(read(published('https://evil.example/https://site.example/')).link, undefined);
  assert.equal(read(status.failureStatus({ formError: 'Falta la foto' })).words, 'Falta la foto');
  assert.deepEqual([
    status.receivedStatus({ edited: true }), status.failureStatus({ formError: 'Falta la foto' }), status.failureStatus({ runUrl }),
    status.publicationStatus({ deployed: false, runUrl }).body, published('https://site.example/'), status.publicationStatus({ deployed: true, withdrawn: true, runUrl }).body,
  ].map(body => read(body).state), ['recibido', 'error', 'fallo', 'fallo', 'publicado', 'retirado']);
  // An older page knows only the first mark.
  const uploading = read(status.uploadingStatus({ edited: true }));
  assert.deepEqual([uploading.state, uploading.isUploading, read(status.receivedStatus({ edited: true })).isUploading], ['recibido', true, false]);

  // What was made before the text was saved is old, whoever answers later.
  const comment = (body, time) => ({ body, created_at: '2030-01-01T00:00:00Z', updated_at: time, user: { login: 'github-actions[bot]' } });
  const both = [comment(status.uploadingStatus({ edited: true }), '2030-01-01T00:01:00Z'), comment(published('https://site.example/'), '2030-01-01T00:02:00Z')];
  assert.equal(answer(both, 'https://site.example').savedAt, '2030-01-01T00:01:00Z');
});
