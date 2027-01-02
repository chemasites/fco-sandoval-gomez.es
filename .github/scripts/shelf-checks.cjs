// The panel of a site without a repository for drafts, from end to end: a draft is a post that Zola leaves out.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { overflows, pick } = require('./browser-tools.cjs');
const { runPanelChecks } = require('./panel-tools.cjs');

runPanelChecks(async ({ check, confirm, demo, device, origin, says, visit }) => {
  const [desktop, phone] = await Promise.all([device(), device({ viewport: { width: 360, height: 740 } })]);
  const folder = path.join(demo.work, 'content/conciertos');
  const files = () => fs.readdirSync(folder).filter(name => name.includes('yecla'));
  const read = () => fs.readFileSync(path.join(folder, '2030-05-06-yecla.md'), 'utf8');
  const status = async () => (await fetch(`${origin}/conciertos/yecla/`)).status;
  const field = (page, id) => page.locator(`.desk-sheet [data-field="${id}"]`);
  const drafts = page => page.locator('.desk-open li').count();
  async function store(page) {
    await page.locator('.desk-store').click();
    await demo.settled();
    await says(page, 'Guardado como borrador.');
  }
  async function newDraft(page) {
    await visit(page, '#crear-concierto');
    await field(page, 'city').fill('Yecla');
    await pick(field(page, 'date'), '2030-05-06');
    await store(page);
  }
  async function openDraft(page) {
    await visit(page);
    await page.locator('.desk-open a', { hasText: 'Yecla' }).first().click();
    await page.waitForFunction(() => document.querySelector('.desk-fields [data-field="city"]')?.value.startsWith('Yecla'));
  }
  async function discard(page) {
    await confirm(page, '.desk-discard', 'Sí, borrar');
    await page.locator('.desk-home').waitFor();
  }

  await check('saves a draft half written, and another device goes on, publishes it and deletes it', async () => {
    await visit(desktop);
    assert.equal(await desktop.locator('#desk-find').count(), 0, 'two posts need no search');
    assert.equal(await desktop.locator('.desk-drafts').isVisible(), false, 'no drafts, no title over them');
    await visit(desktop, '#crear-concierto');
    await field(desktop, 'city').fill('Yecla');
    await desktop.locator('.desk-store').click();
    await says(desktop, 'Para guardarlo falta la fecha');
    await pick(field(desktop, 'date'), '2030-05-06');
    await desktop.locator('.desk-store').click();
    await says(desktop, 'Guardando el borrador');
    await demo.settled();
    await says(desktop, 'Guardado como borrador.');
    assert.match(read(), /^draft = true$/m);
    assert.equal(await status(), 404, 'readers do not see a draft');

    await openDraft(phone);
    assert.equal(await overflows(phone), false);
    assert.equal(await phone.locator('.desk-store').isDisabled(), true, 'there is nothing new to save');
    assert.equal(await phone.locator('.desk-saved').textContent(), '', 'it does not say twice that it is saved');
    await phone.locator('.desk-publish').click();
    await says(phone, 'Para publicar falta el acceso');
    await pick(field(phone, 'access'), 'Público');
    await pick(field(phone, 'time'), '21:30');
    await store(phone);
    assert.match(read(), /^draft = true$[\s\S]*^time = "21:30"$/m);
    await phone.locator('.desk-publish').click();
    await demo.settled();
    await says(phone, 'Publicado.');
    assert.doesNotMatch(read(), /draft/);
    assert.equal(await status(), 200);
    assert.equal(await phone.locator('.desk-store').isVisible(), false, 'what is on the web has no draft to save');

    // The first device had nothing new, so its copy gives way to what is on the web.
    await visit(desktop);
    assert.equal(await drafts(desktop), 0);
    await desktop.locator('.desk-web summary', { hasText: 'Conciertos' }).click();
    await desktop.locator('.desk-web li', { hasText: 'Yecla' }).getByText('Editar').click();
    await desktop.waitForFunction(() => document.querySelector('.desk-fields [data-field="time"]')?.value === '21:30');

    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await demo.settled();
    await says(desktop, 'Ya no está en la web.');
    assert.equal(await status(), 404);
    await openDraft(phone);
    await discard(phone);
    assert.deepEqual(files(), []);
    await visit(desktop);
    assert.equal(await drafts(desktop), 0);
  });

  await check('keeps both versions when two devices change one draft', async () => {
    await newDraft(desktop);
    await openDraft(phone);
    await field(phone, 'venue').fill('Sala del móvil');
    await store(phone);
    await field(desktop, 'venue').fill('Sala del ordenador');
    await desktop.locator('.desk-store').click();
    await says(desktop, 'Se han guardado las dos versiones');
    await demo.settled();
    assert.deepEqual(files(), ['2030-05-06-yecla-sala-del-movil.md'], 'a draft follows its title');
    await visit(desktop);
    assert.equal(await drafts(desktop), 2);
    await desktop.locator('.desk-open a', { hasText: 'otra versión' }).click();
    await discard(desktop);
    await openDraft(desktop);
    await discard(desktop);
  });

  await check('keeps what the site refuses, also after loading the page again', async () => {
    await newDraft(desktop);
    await field(desktop, 'url').fill('sin dirección');
    await desktop.locator('.desk-store').click();
    await says(desktop, 'la dirección debe empezar por https://');
    await openDraft(desktop);
    assert.equal(await field(desktop, 'url').inputValue(), 'sin dirección');
    assert.equal(await drafts(desktop), 1, 'there is one version');
    await field(desktop, 'url').fill('https://example.com/entradas');
    await store(desktop);
    assert.match(read(), /^url = "https:\/\/example\.com\/entradas"$/m);
    await discard(desktop);
  });

  await check('warns before it writes over what another device published', async () => {
    await newDraft(desktop);
    await openDraft(phone);
    await pick(field(phone, 'access'), 'Público');
    await field(desktop, 'region').fill('Murcia');
    await phone.locator('.desk-publish').click();
    await says(phone, 'Publicado.');
    await pick(field(desktop, 'access'), 'Privado');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'se ha editado en otro dispositivo');
    assert.match(read(), /^access = "Público"$/m);
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    assert.match(read(), /^access = "Privado"$/m);
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await says(desktop, 'Ya no está en la web.');
    await openDraft(desktop);
    await discard(desktop);
  });

  await check('does not lose the changes to a draft that another device deleted', async () => {
    await newDraft(desktop);
    await openDraft(phone);
    await field(desktop, 'region').fill('Altiplano');
    await discard(phone);
    assert.deepEqual(files(), []);
    await openDraft(desktop);
    assert.equal(await field(desktop, 'region').inputValue(), 'Altiplano');
    await store(desktop);
    assert.equal(files().length, 1);
    await discard(desktop);
  });

  await check('leaves in its own device what nobody saved', async () => {
    await visit(desktop, '#crear-concierto');
    await field(desktop, 'city').fill('Yecla otra vez');
    await openDraft(desktop);
    await visit(phone);
    assert.equal(await drafts(phone), 0);
  });
}, { shelf: true });
