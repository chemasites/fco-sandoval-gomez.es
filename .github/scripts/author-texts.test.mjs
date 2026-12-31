// What the author's page reads from the site and sends to it. Run by `npm test`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import creator from './content-creator.js';
import { parse, schema, serialize } from '../../static/js/escribir/markdown.js';
import { answer, issueBody, readPost, withdrawalBody } from '../../static/js/escribir/texts.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const KINDS = { articulos: 'nuevo-articulo', trabajos: 'nuevo-trabajo', investigacion: 'nueva-investigacion', publicaciones: 'nueva-publicacion' };

// Only what the page needs of the forms, which are YAML that GitHub reads.
function readForm(kind) {
  const source = fs.readFileSync(path.join(root, `.github/ISSUE_TEMPLATE/${kind}.yml`), 'utf8');
  const fields = source.split(/^  - type: /m).slice(1).map(part => ({
    type: part.split('\n')[0],
    id: /^    id: (\w+)$/m.exec(part)?.[1],
    label: /^      label: (.+)$/m.exec(part)?.[1],
    options: /^      options:$/m.test(part) ? [...part.matchAll(/^        - (.+)$/gm)].map(match => match[1]) : undefined,
    required: /^      required: true$/m.test(part),
  }));
  return { fields: fields.filter(field => field.id) };
}

function sandbox(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'texts-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  for (const section of Object.keys(KINDS)) fs.cpSync(path.join(root, 'content', section), path.join(folder, section), { recursive: true });
  return folder;
}

const posts = Object.keys(KINDS).flatMap(section => fs.readdirSync(path.join(root, 'content', section))
  .filter(name => /^\d{4}-/.test(name)).map(name => `${section}/${name}`));
const send = (body, kind, issueNumber, folder) => creator.saveContent(creator.createContent(body, [kind], { issueNumber, defaultDate: '2030-01-01' }), fs, folder);
const lines = front => front.split('\n').filter(Boolean).map(line => line.replace(/^category = .*/, category => category.toLowerCase()));
// Spaces that Markdown does not show.
const seen = body => body.replace(/[ \t]+\n/g, '\n').replace(/\n\n(?=\{% <\/media)/g, '\n').replace(/([^\n])\n(?=[^\n{!<-])/g, '$1 ').trim();
const split = text => /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(text).slice(1);

test('opening a published post and sending it untouched changes nothing', t => {
  const folder = sandbox(t);
  assert.ok(posts.length >= 60);
  posts.forEach((file, index) => {
    const kind = KINDS[file.split('/')[0]];
    const before = fs.readFileSync(path.join(root, 'content', file), 'utf8');
    const form = readForm(kind);
    const fields = readPost(form, before);
    if ('content' in fields) fields.content = serialize(parse(fields.content));
    send(issueBody(form, { fields, file }, '2030-01-01T00:00:00Z'), kind, 900 + index, folder);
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
  const form = readForm('nuevo-articulo');
  const before = fs.readFileSync(path.join(folder, file), 'utf8');
  const body = withdrawalBody(file, '2030-01-01T00:00:00Z');
  assert.equal(creator.isWithdrawal(body), true);
  assert.equal(creator.isWithdrawal(issueBody(form, { fields: { content: 'Retirado de la web.' }, file }, 'x')), false);
  creator.withdrawContent(body, 77, fs, folder);
  assert.match(split(fs.readFileSync(path.join(folder, file), 'utf8'))[0], /^draft = true$/m);
  send(issueBody(form, { fields: readPost(form, before), file }, 'later'), 'nuevo-articulo', 77, folder);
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

test('only the site itself says that a text is published', () => {
  const at = '2030-01-01T00:00:00Z';
  const bot = { login: 'github-actions[bot]' };
  const published = link => `Contenido publicado: [ver la página](${link}).\n\n<!-- estado: publicado -->`;
  const real = { user: bot, created_at: at, body: published('https://site.example/articulos/a/') };
  assert.deepEqual(answer([real], 'https://site.example').link, 'https://site.example/articulos/a/');
  assert.equal(answer([{ ...real, user: { login: 'someone' } }], 'https://site.example'), null);
  assert.equal(answer([{ ...real, body: published('https://evil.example/https://site.example/') }], 'https://site.example').link, undefined);
  assert.equal(answer([{ ...real, body: 'No se ha publicado: Falta la foto\n\nOtra línea\n\n<!-- estado: error -->' }], 'https://site.example').words, 'Falta la foto');
});
