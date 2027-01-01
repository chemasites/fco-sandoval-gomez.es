const fs = require('fs');
const os = require('os');
const path = require('path');
const { check } = require('./check-folio');
const { mistakes } = require('./folio');

const base = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'test/folio.json'), 'utf8'));
const field = (folio, id) => folio.kinds[0].fields.find(one => one.id === id);

it('accepts a good definition', () => expect(mistakes(base())).toEqual([]));

it.each([
  ['no kinds', folio => { folio.kinds = []; }, 'no kinds'],
  ['two kinds in one section', folio => { folio.kinds[1].section = 'articulos'; }, 'shares the section'],
  ['a field that Zola uses', folio => { field(folio, 'category').id = 'slug'; }, 'cannot have that name'],
  ['a field twice', folio => { folio.kinds[0].fields.unshift({ ...field(folio, 'title') }); }, 'repeats a field'],
  ['no title', folio => { folio.kinds[0].fields.shift(); }, 'needs the field title'],
  ['a choice without options', folio => { delete field(folio, 'category').options; }, 'needs options'],
  ['an unknown type', folio => { field(folio, 'category').type = 'list'; }, 'unknown type'],
  ['a title made from a field that is not there', folio => { folio.kinds[3].title_from = ['town']; }, 'must name text fields'],
  ['a title made from a field that may be empty', folio => { folio.kinds[3].title_from = ['venue']; }, 'must be required'],
  ['a title_from that is not a list', folio => { folio.kinds[3].title_from = 'city'; }, 'must be a list'],
  ['two titles', folio => { folio.kinds[0].title_from = ['category']; }, 'keep one'],
  ['the content before the end', folio => { folio.kinds[0].fields.reverse(); }, 'last field'],
])('refuses %s', (_, spoil, words) => {
  const folio = base();
  spoil(folio);
  expect(mistakes(folio).join('\n')).toContain(words);
});

it('finds a field that no reader sees', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-'));
  fs.mkdirSync(path.join(root, 'templates'));
  fs.writeFileSync(path.join(root, 'folio.json'), JSON.stringify(base()));
  fs.writeFileSync(path.join(root, 'templates/page.html'), 'extra.category extra.location extra.source extra.url extra.format extra.city extra.access extra.venue extra.time extra.region extra.price');
  expect(check(root).filter(words => words.includes('no reader'))).toEqual([expect.stringContaining('fills in year')]);
  fs.rmSync(root, { recursive: true });
});

it('finds the posts that no longer fit', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-'));
  const folio = base();
  for (const { section } of folio.kinds) {
    fs.mkdirSync(path.join(root, 'content', section), { recursive: true });
    fs.writeFileSync(path.join(root, 'content', section, '_index.md'), 'sort_by = "date"');
  }
  fs.writeFileSync(path.join(root, 'folio.json'), JSON.stringify(folio));
  const post = category => fs.writeFileSync(path.join(root, 'content/articulos/2026-01-01-a.md'), `+++\ntitle = "A"\ndescription = "B"\n[extra]\ncategory = "${category}"\n+++\nTexto`);
  post('Oficio');
  expect(check(root)).toEqual([]);
  post('Otra');
  expect(check(root)).toEqual(['content/articulos/2026-01-01-a.md: category is "Otra", which is not an option in folio.json']);
  fs.rmSync(root, { recursive: true });
});
