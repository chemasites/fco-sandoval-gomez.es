const fs = require('fs');
const os = require('os');
const path = require('path');
const { publishIssue, FormError } = require('./publish-issue');

const ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const PHOTO = `https://github.com/casa/web.es-drafts/raw/borradores/fotos/${ID}.jpg`;
const body = (content, file = 'nuevo') => `<!-- archivo: ${file} tipo: articulo enviado: 2026-12-31T23:30:00Z -->\n\n### title\n\nLa casa 2026-05-10\n\n### description\n\nUna casa.\n\n### category\n\nOficio\n\n### image\n\n${PHOTO}\n\n### content\n\n${content}`;
const issue = (text, more) => ({ number: 7, state: 'open', created_at: '2026-12-31T23:30:00Z', body: text, ...more });

let folder;
let options;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-'));
  fs.mkdirSync(path.join(folder, 'content/articulos'), { recursive: true });
  options = {
    root: path.join(folder, 'content'),
    staticRoot: path.join(folder, 'static'),
    token: 'llave',
    resize: async buffer => buffer,
    fetch: jest.fn(async () => ({ ok: true, arrayBuffer: async () => Buffer.from('foto') })),
  };
});
afterEach(() => fs.rmSync(folder, { recursive: true }));
const post = () => fs.readFileSync(path.join(folder, 'content/articulos/2027-01-01-la-casa-2026-05-10.md'), 'utf8');

it('publishes a text of the page with its private photos copied into the site', async () => {
  const result = await publishIssue(issue(body(`Hola.\n\n![El patio](${PHOTO})`)), options);
  expect(result).toMatchObject({ contentPath: 'articulos/la-casa-2026-05-10/', verb: 'add new' });
  expect(post()).toContain('\ndate = 2027-01-01\n');
  expect(post()).toContain(`![El patio](/images/articulos/2027-01-01-la-casa-2026-05-10/${ID}.jpg)`);
  expect(post()).toContain(`image = "images/articulos/2027-01-01-la-casa-2026-05-10/${ID}.jpg"`);
  expect(post()).not.toContain('web.es-drafts');
  expect(options.fetch).toHaveBeenCalledTimes(1);
  expect(options.fetch.mock.calls[0]).toEqual([
    `https://api.github.com/repos/casa/web.es-drafts/contents/fotos/${ID}.jpg?ref=borradores`,
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer llave' }) }),
  ]);
});

it('keeps a photo that is already on the site when the text is corrected', async () => {
  await publishIssue(issue(body(`![El patio](${PHOTO})`)), options);
  const local = `/images/articulos/2027-01-01-la-casa-2026-05-10/${ID}.jpg`;
  const corrected = body(`Corregido.\n\n![El patio](${local})`).replace(PHOTO, local.slice(1));
  expect(await publishIssue(issue(corrected), options)).toMatchObject({ verb: 'update' });
  expect(post()).toContain(`image = "${local.slice(1)}"`);
  expect(fs.existsSync(path.join(folder, 'static', local))).toBe(true);
  expect(options.fetch).toHaveBeenCalledTimes(1);
});

it('does not publish a text whose private photo cannot be read', async () => {
  for (const fetch of [async () => ({ ok: false }), async () => { throw new Error('offline'); }]) {
    await expect(publishIssue(issue(body(`![](${PHOTO})`)), { ...options, fetch })).rejects.toThrow(FormError);
  }
});

it('publishes the photo as it came when the resizer is missing', async () => {
  await publishIssue(issue(body('Hola.')), { ...options, resize: async () => { throw new Error('no sharp'); } });
  expect(fs.readdirSync(path.join(folder, 'static/images/articulos/2027-01-01-la-casa-2026-05-10'))).toEqual([`${ID}.jpg`]);
});

it('withdraws a post', async () => {
  await publishIssue(issue(body('Hola.')), options);
  const file = 'articulos/2027-01-01-la-casa-2026-05-10.md';
  const withdrawn = await publishIssue(issue(`<!-- archivo: ${file} tipo: articulo enviado: x -->\n\nRetirado de la web.`), options);
  expect(withdrawn).toMatchObject({ contentPath: '', verb: 'withdraw' });
  expect(post()).toContain('\ndraft = true\n');
});

it('says so when the text to withdraw is not on the site', async () => {
  await expect(publishIssue(issue('<!-- archivo: articulos/2020-01-01-nada.md tipo: articulo enviado: x -->\n\nRetirado de la web.'), options)).rejects.toThrow('No encuentro');
});

it('publishes the photo as it came when the resizer is not installed', async () => {
  jest.doMock('sharp', () => { throw new Error("Cannot find module 'sharp'"); });
  await publishIssue(issue(body('Hola.')), { ...options, resize: undefined });
  expect(fs.readdirSync(path.join(folder, 'static/images/articulos/2027-01-01-la-casa-2026-05-10'))).toEqual([`${ID}.jpg`]);
  jest.dontMock('sharp');
});

it('deletes a text with its photos, and does not mind one that is gone', async () => {
  const deletion = '<!-- archivo: articulos/2027-01-01-la-casa-2026-05-10.md tipo: articulo enviado: x -->\n\nBorrado.';
  await publishIssue(issue(body('Hola.')), options);
  await publishIssue(issue(deletion.replace('Borrado.', 'Retirado de la web.')), options);
  const photos = path.join(folder, 'static/images/articulos/2027-01-01-la-casa-2026-05-10');
  expect(fs.existsSync(photos)).toBe(true);
  expect(await publishIssue(issue(deletion), options)).toMatchObject({ verb: 'delete' });
  expect(fs.existsSync(photos)).toBe(false);
  expect(await publishIssue(issue(deletion), options)).toMatchObject({ verb: 'delete', filename: null });
});

it('runs again the publication of a new text that was saved already', async () => {
  await publishIssue(issue(body('Hola.')), { ...options, isNew: true });
  const first = post();
  expect(await publishIssue(issue(body('Hola.')), { ...options, isNew: true })).toMatchObject({ verb: 'update' });
  expect(post()).toBe(first);
});

it('deletes only the draft that it names, whatever number an older one has', async () => {
  const write = (name, more) => fs.writeFileSync(path.join(folder, 'content/articulos', name), `+++\ntitle = "T"\ndate = 2020-01-01\ndraft = true\n\n[extra]\n${more}+++\n`);
  write('2020-01-01-viejo.md', 'source_issue = 7\n');
  write('2021-01-01-mano.md', '');
  await publishIssue(issue('<!-- archivo: articulos/2021-01-01-mano.md tipo: articulo enviado: x -->\n\nBorrado.'), { ...options, isNew: true });
  expect(fs.readdirSync(path.join(folder, 'content/articulos'))).toEqual(['2020-01-01-viejo.md']);
});

it('never takes the post of another for its own, in a site that changed repository', async () => {
  const old = path.join(folder, 'content/articulos/2020-01-01-de-antes.md');
  const before = '+++\ntitle = "De antes"\ndate = 2020-01-01\n\n[extra]\nsource_issue = 7\n+++\n\nTexto.\n';
  fs.writeFileSync(old, before);
  expect(await publishIssue(issue(body('Hola.')), { ...options, isNew: true })).toMatchObject({ verb: 'add new' });
  expect(fs.readFileSync(old, 'utf8')).toBe(before.replace('source_issue = 7\n', ''));
  await publishIssue(issue(body('Corregido.')), options);
  expect(post()).toContain('Corregido.');
  expect(fs.readFileSync(old, 'utf8')).toContain('Texto.');
});

it('keeps the tables that the panel does not know', async () => {
  const file = path.join(folder, 'content/articulos/2020-01-01-a-mano.md');
  fs.writeFileSync(file, '+++\ntitle = "A mano"\ndescription = "Uno"\ndate = 2020-01-01\naliases = [\n  "/viejo/",\n]\n\n[taxonomies]\ntags = ["madera"]\n\n[extra]\ncategory = "Oficio"\ntoc = true\n\n[extra.seo]\nkeywords = "a, b"\n\n[[extra.links]]\nurl = "https://example.com"\n+++\n\nTexto.\n');
  await publishIssue(issue(body('Corregido.', 'articulos/2020-01-01-a-mano.md')), { ...options, isNew: true });
  const text = fs.readFileSync(file, 'utf8');
  expect(text).toMatch(/aliases = \[\n {2}"\/viejo\/",\n\]\n\[extra\]\n[\s\S]*toc = true\n\n\[taxonomies\]\ntags = \["madera"\]\n\n\[extra\.seo\]\nkeywords = "a, b"\n\n\[\[extra\.links\]\]\nurl = "https:\/\/example\.com"\n\+\+\+\n\nCorregido\./);
});

describe('a draft', () => {
  const link = { title: 'Una entrevista', source: 'El Diario', url: 'https://example.com/a' };
  const send = (fields, { mark = '', updated = '2026-12-31T10:00:00Z' } = {}) => ({
    number: 31, created_at: '2026-12-28T10:00:00Z', updated_at: updated,
    body: `<!-- archivo: nuevo tipo: enlace enviado: 2026-12-28T10:00:00Z${mark} -->\n\n${Object.entries(fields).map(([id, value]) => `### ${id}\n\n${value}`).join('\n\n')}`,
  });
  let root;
  const folder = () => path.join(root, 'prensa');
  const read = name => fs.readFileSync(path.join(folder(), name), 'utf8');
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-'));
    fs.mkdirSync(folder());
  });
  afterEach(() => fs.rmSync(root, { recursive: true }));
  const publish = (...args) => publishIssue(send(...args), { root, staticRoot: root });

  it('has no address or date until it is published, and says what it lacks', async () => {
    expect(await publish(link, { mark: ' borrador' })).toMatchObject({ verb: 'draft', contentPath: '' });
    expect(read('2026-12-28-una-entrevista.md')).toMatch(/description = ""\ndate = 2026-12-28\ndraft = true[\s\S]*unpublished = true\nundated = true/);
    const done = await publish({ ...link, title: 'Gran entrevista', description: 'Hablamos.' });
    expect(done).toMatchObject({ verb: 'update', contentPath: 'prensa/gran-entrevista/' });
    expect(fs.readdirSync(folder())).toEqual(['2026-12-31-gran-entrevista.md']);
    expect(read('2026-12-31-gran-entrevista.md')).not.toMatch(/draft|unpublished|undated/);
  });

  it('keeps its address when it was on the web before', async () => {
    await publish({ ...link, description: 'Hablamos.' });
    await publishIssue({ ...send({}), body: '<!-- archivo: nuevo tipo: enlace enviado: x -->\n\nRetirado de la web.' }, { root, staticRoot: root });
    await publish({ ...link, title: 'Otra' }, { mark: ' borrador' });
    expect(fs.readdirSync(folder())).toEqual(['2026-12-28-una-entrevista.md']);
    expect(read('2026-12-28-una-entrevista.md')).not.toContain('unpublished');
  });

  it('cannot hide or delete what is on the web', async () => {
    await publish({ ...link, description: 'Hablamos.' });
    await expect(publish(link, { mark: ' borrador' })).rejects.toThrow('ya está en la web');
    await expect(publishIssue({ ...send({}), body: '<!-- archivo: nuevo tipo: enlace enviado: x -->\n\nBorrado.' }, { root, staticRoot: root })).rejects.toThrow('Quítalo de la web');
    expect(read('2026-12-28-una-entrevista.md')).not.toContain('draft');
  });
});
