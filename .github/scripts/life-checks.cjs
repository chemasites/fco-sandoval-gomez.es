// The life of a text of each kind that this site publishes: written in the panel with every field, published, seen on the web,
// corrected, taken off and deleted. It reads folio.json, so a new kind is checked with nothing to write.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pick } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');
const { runPanelChecks } = require('./panel-tools.cjs');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');
// An event must be in the future: some sites leave the past ones out.
const DAY = `${new Date().getFullYear() + 1}-12-30`;
const VALUES = { text: id => `Dato de ${id.replaceAll('_', ' ')}`, url: id => `https://example.org/${id}`, date: () => DAY, time: () => '21:30', number: () => '12' };

runPanelChecks(async ({ body, check, confirm, demo, device, origin, says, visit }) => {
  const desktop = await device();
  for (const [kind, { section, fields, title_from: titleFrom }] of Object.entries(loadFolio(demo.work).kinds)) {
    await check(`${kind}: written, published, corrected, taken off and deleted`, async () => {
      const asked = new Map(fields.map(field => [field.id, field]));
      await visit(desktop, `#crear-${kind}`);
      const write = async (id, type, options, more = '') => {
        const field = desktop.locator(`.desk-sheet [data-field="${id}"]:visible`);
        if (type === 'image') return desktop.locator('.desk-cover input[type="file"]').setInputFiles(PHOTO);
        if (type === 'content') return body(desktop).fill(`El texto entero.${more}`);
        if (['choice', 'date', 'time'].includes(type)) return pick(field, options?.[0] ?? VALUES[type](id));
        return field.fill(VALUES[type](id) + more);
      };
      for (const { id, type, options } of fields) await write(id, type, options);
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Publicado.');

      const folder = path.join(demo.work, 'content', section);
      const mine = () => fs.readdirSync(folder).filter(file => file.includes('dato-de'));
      assert.equal(mine().length, 1, 'one file for one text');
      const address = await desktop.locator('.desk-message .btn').getAttribute('href');
      const web = async () => {
        const pages = [address, `${origin}/${section}/`];
        return (await Promise.all(pages.map(async page => (await desktop.request.get(page)).text()))).join('\n');
      };
      const first = await web();
      // What a site does with the summary, a day or a choice is its own business.
      for (const { id, type } of fields) {
        if (['title', 'content'].includes(id) || (['text', 'url'].includes(type) && id !== 'description')) assert.ok(first.includes(id === 'content' ? 'El texto entero.' : VALUES[type](id)), `no reader sees ${id}`);
        if (type === 'image') assert.match(first, /images\/[\w-]+\/[\w-]*dato-de[\w-]*\/[\w-]+\.jpg/, 'no reader sees the photo');
      }

      const { id, type, options } = asked.get(asked.has('content') ? 'content' : titleFrom?.find(one => asked.get(one).type === 'text') ?? 'title');
      await write(id, type, options, ' Corregido');
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Cambios publicados.');
      assert.match(await web(), /Corregido/);
      assert.equal(mine().length, 1, 'a correction keeps the file');

      await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
      await says(desktop, 'Ya no está en la web.');
      assert.doesNotMatch(await web(), /Corregido/);
      await confirm(desktop, '.desk-discard', 'Sí, borrar');
      await desktop.locator('.desk-home').waitFor();
      await demo.settled();
      assert.deepEqual(mine(), []);
      const photos = path.join(demo.work, 'static/images', section);
      assert.deepEqual(fs.existsSync(photos) ? fs.readdirSync(photos).filter(name => name.includes('dato-de')) : [], []);
    });
  }
}, { fixture: false });
