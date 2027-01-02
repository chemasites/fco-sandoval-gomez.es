// The panel of a site without a repository for drafts, from end to end: a draft is a post that Zola leaves out.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, overflows, pick, runChecks } = require('./browser-tools.cjs');

runChecks(async () => {
  const demo = await startDemo({ delay: 50, fixture: true, shelf: true });
  const { origin } = demo;
  const browser = await openBrowser();
  const errors = [];
  const folder = path.join(demo.work, 'content/conciertos');
  const file = path.join(folder, '2030-05-06-yecla.md');
  const read = () => fs.readFileSync(file, 'utf8');
  async function device(viewport) {
    const context = await browser.newContext({ viewport });
    await context.route(url => url.origin !== origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    const visit = async (hash = '') => {
      await page.goto('about:blank');
      await page.goto(`${origin}/admin/${hash}`);
      await page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent !== 'Cargando…');
    };
    return {
      page,
      visit,
      field: id => page.locator(`.desk-sheet [data-field="${id}"]`),
      says: words => page.waitForFunction(text => document.querySelector('.desk-message').textContent.includes(text), words),
      openDraft: async () => {
        await visit();
        await page.locator('.desk-open a', { hasText: 'Yecla' }).first().click();
        await page.waitForFunction(() => document.querySelector('.desk-fields [data-field="city"]')?.value.startsWith('Yecla'));
      },
      twice: async (button, words) => {
        await page.locator(button).click();
        await page.locator(button, { hasText: words }).waitFor();
        await page.waitForTimeout(750);
        await page.locator(button).click();
      },
    };
  }
  const status = async name => (await fetch(`${origin}/conciertos/${name}/`)).status;

  try {
    const desktop = await device({ width: 1280, height: 900 });
    const phone = await device({ width: 360, height: 740 });

    // Half written: it needs a name, and nothing else.
    await desktop.visit();
    assert.equal(await desktop.page.locator('#desk-find').count(), 0, 'two posts need no search');
    assert.equal(await desktop.page.locator('.desk-drafts').isVisible(), false, 'no drafts, no title over them');
    await desktop.visit('#crear-concierto');
    await desktop.field('city').fill('Yecla');
    await desktop.page.locator('.desk-store').click();
    await desktop.says('Para guardarlo falta la fecha');
    await pick(desktop.field('date'), '2030-05-06');
    await desktop.page.locator('.desk-store').click();
    await desktop.says('Guardando el borrador');
    await demo.settled();
    await desktop.says('Guardado como borrador.');
    assert.match(read(), /^draft = true$/m);
    assert.equal(await status('yecla'), 404, 'readers do not see a draft');

    // Another device finds it, goes on and publishes it.
    await phone.openDraft();
    assert.equal(await overflows(phone.page), false);
    assert.equal(await phone.page.locator('.desk-store').isDisabled(), true, 'there is nothing new to save');
    assert.equal(await phone.page.locator('.desk-saved').textContent(), '', 'it does not say twice that it is saved');
    await phone.page.locator('.desk-publish').click();
    await phone.says('Para publicar falta el acceso');
    await pick(phone.field('access'), 'Público');
    await pick(phone.field('time'), '21:30');
    await phone.page.locator('.desk-store').click();
    await demo.settled();
    await phone.says('Guardado como borrador.');
    assert.match(read(), /^draft = true$[\s\S]*^time = "21:30"$/m);
    await phone.page.locator('.desk-publish').click();
    await demo.settled();
    await phone.says('Publicado.');
    assert.doesNotMatch(read(), /draft/);
    assert.equal(await status('yecla'), 200);
    assert.equal(await phone.page.locator('.desk-store').isVisible(), false, 'what is on the web has no draft to save');

    // The first device had nothing new, so its copy gives way to what is on the web.
    await desktop.visit();
    assert.equal(await desktop.page.locator('.desk-open li').count(), 0);
    await desktop.page.locator('.desk-web summary', { hasText: 'Conciertos' }).click();
    await desktop.page.locator('.desk-web li', { hasText: 'Yecla' }).getByText('Editar').click();
    await desktop.page.waitForFunction(() => document.querySelector('.desk-fields [data-field="time"]')?.value === '21:30');

    // Taken off, it is a draft again on every device, and a draft can be deleted.
    await desktop.twice('.desk-withdraw', 'Sí, quitar de la web');
    await demo.settled();
    await desktop.says('Ya no está en la web.');
    assert.equal(await status('yecla'), 404);
    await phone.openDraft();
    await phone.twice('.desk-discard', 'Sí, borrar');
    await phone.page.locator('.desk-home').waitFor();
    assert.equal(fs.existsSync(file), false);
    await desktop.visit();
    assert.equal(await desktop.page.locator('.desk-open li').count(), 0);

    // Two devices change one draft: both versions stay, and saving one does not write over the other.
    await desktop.visit('#crear-concierto');
    await desktop.field('city').fill('Yecla');
    await pick(desktop.field('date'), '2030-05-06');
    await desktop.page.locator('.desk-store').click();
    await demo.settled();
    await desktop.says('Guardado como borrador.');
    await phone.openDraft();
    await phone.field('venue').fill('Sala del móvil');
    await phone.page.locator('.desk-store').click();
    await demo.settled();
    await phone.says('Guardado como borrador.');
    await desktop.field('venue').fill('Sala del ordenador');
    await desktop.page.locator('.desk-store').click();
    await desktop.says('Se han guardado las dos versiones');
    await demo.settled();
    const saved = () => fs.readdirSync(folder).filter(name => name.includes('yecla'));
    assert.deepEqual(saved(), ['2030-05-06-yecla-sala-del-movil.md'], 'a draft follows its title');
    await desktop.visit();
    assert.equal(await desktop.page.locator('.desk-open li').count(), 2);
    await desktop.page.locator('.desk-open a', { hasText: 'otra versión' }).click();
    await desktop.twice('.desk-discard', 'Sí, borrar');
    await desktop.page.locator('.desk-home').waitFor();

    // A draft that the site refuses keeps what he typed, also after loading the page again.
    await desktop.openDraft();
    await desktop.field('url').fill('sin dirección');
    await desktop.page.locator('.desk-store').click();
    await desktop.says('la dirección debe empezar por https://');
    await desktop.openDraft();
    assert.equal(await desktop.field('url').inputValue(), 'sin dirección');
    assert.equal(await desktop.page.locator('.desk-open li').count(), 1, 'there is one version');
    await desktop.field('url').fill('https://example.com/entradas');
    await desktop.page.locator('.desk-store').click();
    await desktop.says('Guardado como borrador.');
    assert.match(fs.readFileSync(path.join(folder, saved()[0]), 'utf8'), /^url = "https:\/\/example\.com\/entradas"$/m);

    // One publishes it while the other has changes: he is told before he writes over it.
    await phone.openDraft();
    await pick(phone.field('access'), 'Público');
    await desktop.field('region').fill('Murcia');
    await phone.page.locator('.desk-publish').click();
    await phone.says('Publicado.');
    await pick(desktop.field('access'), 'Privado');
    await desktop.page.locator('.desk-publish').click();
    await desktop.says('se ha editado en otro dispositivo');
    assert.match(fs.readFileSync(path.join(folder, saved()[0]), 'utf8'), /^access = "Público"$/m);
    await desktop.page.locator('.desk-publish').click();
    await desktop.says('Publicado.');
    assert.match(fs.readFileSync(path.join(folder, saved()[0]), 'utf8'), /^access = "Privado"$/m);
    await desktop.twice('.desk-withdraw', 'Sí, quitar de la web');
    await desktop.says('Ya no está en la web.');

    // One deletes it while the other has changes: they are not lost, and can be saved again.
    await desktop.openDraft();
    await desktop.field('region').fill('Altiplano');
    await phone.openDraft();
    await phone.twice('.desk-discard', 'Sí, borrar');
    await phone.page.locator('.desk-home').waitFor();
    assert.deepEqual(saved(), []);
    await desktop.openDraft();
    assert.equal(await desktop.field('region').inputValue(), 'Altiplano');
    await desktop.page.locator('.desk-store').click();
    await demo.settled();
    await desktop.says('Guardado como borrador.');
    assert.equal(saved().length, 1);
    await desktop.twice('.desk-discard', 'Sí, borrar');
    await desktop.page.locator('.desk-home').waitFor();

    // What nobody saved lasts in its own device.
    await desktop.visit('#crear-concierto');
    await desktop.field('city').fill('Yecla otra vez');
    await desktop.openDraft();
    await phone.visit();
    assert.equal(await phone.page.locator('.desk-open li').count(), 0);

    assert.deepEqual(errors, []);
    console.log('Shelf checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
