const fs = require('fs');
const os = require('os');
const path = require('path');
const { publishIssue, FormError } = require('./publish-issue');

const ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const PHOTO = `https://github.com/casa/privado/raw/borradores/fotos/${ID}.jpg`;
const body = (content, file = 'nuevo') => `<!-- archivo: ${file} enviado: 2026-12-31T23:30:00Z -->\n\n### Título\n\nLa casa 2026-05-10\n\n### Descripción\n\nUna casa.\n\n### Fecha\n\n_No response_\n\n### Categoría\n\nPatrimonio\n\n### Imagen destacada\n\n![](${PHOTO})\n\n### Contenido\n\n${content}`;
const issue = (text, more) => ({ number: 7, state: 'open', created_at: '2026-12-31T23:30:00Z', labels: [{ name: 'nuevo-articulo' }], body: text, ...more });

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
  expect(post()).not.toContain('privado');
  expect(options.fetch).toHaveBeenCalledTimes(1);
  expect(options.fetch.mock.calls[0]).toEqual([
    `https://api.github.com/repos/casa/privado/contents/fotos/${ID}.jpg?ref=borradores`,
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer llave' }) }),
  ]);
});

it('keeps a photo that is already on the site when the text is corrected', async () => {
  await publishIssue(issue(body(`![El patio](${PHOTO})`)), options);
  const local = `/images/articulos/2027-01-01-la-casa-2026-05-10/${ID}.jpg`;
  const corrected = body(`Corregido.\n\n![El patio](${local})`).replace(PHOTO, local);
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

it('withdraws a post and brings it back to the same address and day', async () => {
  await publishIssue(issue(body('Hola.')), options);
  const file = 'articulos/2027-01-01-la-casa-2026-05-10.md';
  const withdrawn = await publishIssue(issue(`<!-- archivo: ${file} enviado: x -->\n\nRetirado de la web.`), options);
  expect(withdrawn).toMatchObject({ contentPath: '', verb: 'withdraw' });
  expect(post()).toContain('\ndraft = true\n');
  await publishIssue(issue(body('Vuelve.', file).replace('_No response_', '2027-01-01')), options);
  expect(post()).toContain('Vuelve.');
  expect(post()).not.toContain('draft');
  expect(fs.readdirSync(path.join(folder, 'content/articulos'))).toHaveLength(1);
});

it('says so when the text to withdraw is not on the site', async () => {
  await expect(publishIssue(issue('<!-- archivo: articulos/2020-01-01-nada.md enviado: x -->\n\nRetirado de la web.'), options)).rejects.toThrow('No encuentro');
});
