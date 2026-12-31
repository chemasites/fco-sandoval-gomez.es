// What the author's page reads from the site and sends to it. Run by `npm test`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import creator from './content-creator.js';
import status from './publication-status.js';
import { parse, schema, serialize } from '../../static/js/escribir/markdown.js';
import { KINDS, answer, issueBody, kindOf, readForm, readPost, stateOf, withdrawalBody } from '../../static/js/escribir/texts.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sections = Object.values(KINDS).map(({ section }) => section);
const formOf = kind => readForm(load(fs.readFileSync(path.join(root, `.github/ISSUE_TEMPLATE/${kind}.yml`), 'utf8')).body);

function sandbox(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'texts-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const section of sections) fs.cpSync(path.join(root, 'content', section), path.join(folder, section), { recursive: true });
  return folder;
}

const posts = sections.flatMap(section => fs.readdirSync(path.join(root, 'content', section))
  .filter(name => /^\d{4}-/.test(name)).map(name => `${section}/${name}`));
const send = (body, kind, issueNumber, folder) => creator.saveContent(creator.createContent(body, [kind], { issueNumber, defaultDate: '2030-01-01' }), fs, folder);
const lines = front => front.split('\n').filter(Boolean).map(line => line.replace(/^category = .*/, category => category.toLowerCase()));
// Publishing puts these two again: the issue that sent the post, and whether it is off the site.
const own = front => lines(front).filter(line => !/^(?:source_issue|draft) = /.test(line));
// Spaces that Markdown does not show.
const seen = body => body.replace(/[ \t]+\n/g, '\n').replace(/\n\n(?=\{% <\/media)/g, '\n').replace(/([^\n])\n(?=[^\n{!<-])/g, '$1 ').trim();
const split = text => /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(text).slice(1);

test('opening a published post and sending it untouched changes nothing', t => {
  const folder = sandbox(t);
  assert.ok(posts.length >= 60);
  posts.forEach((file, index) => {
    const kind = kindOf(file);
    const before = fs.readFileSync(path.join(root, 'content', file), 'utf8');
    const form = formOf(kind);
    const fields = readPost(form, before);
    if ('content' in fields) fields.content = serialize(parse(fields.content));
    send(issueBody(form, { fields, file }, '2030-01-01T00:00:00Z'), kind, 900 + index, folder);
    const [oldFront, oldBody] = split(before);
    const [front, body] = split(fs.readFileSync(path.join(folder, file), 'utf8'));
    assert.deepEqual(new Set(lines(front)), new Set([...own(oldFront), `source_issue = ${900 + index}`]), file);
    assert.equal(seen(body), seen(oldBody), file);
  });
  assert.equal(fs.readdirSync(folder, { recursive: true }).filter(name => /\d{4}-.*\.md$/.test(name)).length, posts.length, 'no post is written twice');
});

test('a withdrawn post leaves the site and comes back as it was', t => {
  const folder = sandbox(t);
  const file = posts.find(name => name.startsWith('articulos/'));
  const form = formOf('nuevo-articulo');
  const before = fs.readFileSync(path.join(folder, file), 'utf8');
  const body = withdrawalBody(file, '2030-01-01T00:00:00Z');
  assert.equal(creator.isWithdrawal(body), true);
  assert.equal(creator.isWithdrawal(issueBody(form, { fields: { content: 'Retirado de la web.' }, file }, 'x')), false);
  creator.withdrawContent(body, 77, fs, folder);
  assert.match(split(fs.readFileSync(path.join(folder, file), 'utf8'))[0], /^draft = true$/m);
  send(issueBody(form, { fields: readPost(form, before), file }, 'later'), 'nuevo-articulo', 77, folder);
  const [front, article] = split(fs.readFileSync(path.join(folder, file), 'utf8'));
  assert.deepEqual(new Set(lines(front)), new Set([...own(split(before)[0]), 'source_issue = 77']));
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
    ['edited', after('publicado', 'now'), true],
    ['withdrawn', after('retirado', 'now'), false],
    ['rejected', after('error', 'now'), true],
    ['failed', after('fallo'), false],
  ]) assert.equal(stateOf(text, onSite), state);
});

test('the page names every module it is made of', () => {
  const [, named] = /set modules = (\[.+\])/.exec(fs.readFileSync(path.join(root, 'templates/escribir.html'), 'utf8'));
  const files = fs.readdirSync(path.join(root, 'static/js/escribir')).filter(name => name !== 'page.js').map(name => `escribir/${path.parse(name).name}`);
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
});
