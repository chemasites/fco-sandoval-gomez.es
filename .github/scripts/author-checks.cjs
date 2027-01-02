// The life of a text from end to end, as its author sees it: against the GitHub of author-demo.cjs, with the real scripts and
// real builds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { overflows, pick } = require('./browser-tools.cjs');
const { PHONE, runPanelChecks } = require('./panel-tools.cjs');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');

runPanelChecks(async ({ body, browser, check, confirm, demo, device, github, newCard, origin, saved, says, texts, valueOf, visit }) => {
  const [desktop, phone] = await Promise.all([device(), device(PHONE)]);
  await check('writes an article with photos, finds it on another device, and readers see what he saw', async () => {
    await visit(desktop);
    await desktop.locator('.desk-new a').first().click();
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'falta el título, el resumen, la categoría y el texto');
    await desktop.keyboard.type('La casa del molino');
    await desktop.keyboard.press('Enter');
    await desktop.keyboard.type('Cuatro siglos en pie.');
    await body(desktop).click();
    await desktop.keyboard.type('Primer párrafo.');
    await desktop.keyboard.press('Enter');
    await desktop.keyboard.type('El patio, con ');
    await desktop.locator('[data-run="bold"]').click();
    await desktop.keyboard.type('negrita');
    await desktop.locator('[data-run="bold"]').click();
    await desktop.keyboard.type(' y {{ llaves }}.');
    await desktop.keyboard.press('Enter');
    await desktop.locator('.desk-tools input[type="file"]').setInputFiles(PHOTO);
    await desktop.locator('.desk-photo[data-state="ready"]').waitFor();
    await desktop.locator('.desk-photo-state', { hasText: 'Sin descripción' }).waitFor();
    await desktop.keyboard.type('Este texto va al lado de la foto.');
    await desktop.locator('.desk-photo img').click();
    await desktop.locator('.desk-photo').getByRole('button', { name: 'A la izquierda del texto' }).click();
    assert.equal(await desktop.locator('.desk-body .media-left p').textContent(), 'Este texto va al lado de la foto.');
    await body(desktop).getByText('Primer párrafo.').dblclick({ position: { x: 5, y: 8 } });
    await desktop.locator('[data-run="link"]').click();
    await desktop.keyboard.type('https://example.com/');
    await desktop.keyboard.press('Enter');
    assert.equal(await body(desktop).locator('a[href="https://example.com/"]').textContent(), 'Primer');
    assert.equal(await desktop.locator('[data-run="link"]').getAttribute('aria-expanded'), 'false');
    const category = desktop.locator('[data-field="category"]');
    await pick(category, 'Oficio');
    assert.equal(await category.evaluate(valueOf), 'Oficio');
    await desktop.locator('.desk-cover .article-hero img').evaluate(image => image.decode());
    await saved(desktop);
    await visit(phone);
    await phone.locator('.desk-open').getByText('La casa del molino').click();
    assert.equal(await body(phone).locator('strong').textContent(), 'negrita');
    await phone.locator('.desk-photo img').evaluate(image => image.decode());
    assert.equal(await overflows(phone), false);

    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Suele tardar cerca de un minuto');
    await demo.settled();
    await says(desktop, 'Publicado.');
    await says(desktop, 'Una foto no tiene descripción.');
    const [{ sent, issue }] = texts();
    assert.equal(sent.action, 'publish');
    assert.equal(github.issues.find(({ number }) => number === issue).state, 'closed');
    const reader = await device();
    await reader.goto(await desktop.locator('.desk-message a.btn').getAttribute('href'));
    assert.equal(await reader.locator('.article-page h1').textContent(), 'La casa del molino');
    assert.deepEqual((await reader.locator('.article-body p').allTextContents()).map(text => text.trim()).filter(Boolean),
      ['Primer párrafo.', 'El patio, con negrita y {{ llaves }}.', 'Este texto va al lado de la foto.']);
    for (const photo of await reader.locator('.article-hero img, .article-body .media-left img').all()) await photo.evaluate(image => image.decode());
    assert.equal(await reader.locator('.article-hero img').count(), 1, 'the first photo is the cover');
    assert.equal((await reader.content()).includes('web-drafts'), false, 'nothing names the private repository');
    await reader.context().close();
    await visit(desktop);
    await desktop.locator('.desk-web').getByText('La casa del molino').waitFor();
    await desktop.waitForFunction(() => document.querySelector('.desk-drafts').hidden);
    assert.equal(texts().length, 0, 'what is on the site leaves the desk');
  });

  await check('corrects an old post without losing anything of it', async () => {
    const old = 'articulos/como-se-encola-una-silla/';
    const reader = await device();
    const article = async () => {
      await reader.goto(`${origin}/${old}?${Math.random()}`);
      return (await reader.locator('.article-body').innerText()).replace(/\s+/g, ' ');
    };
    const before = await article();
    await visit(desktop);
    await desktop.locator('.desk-web li', { hasText: 'encola una silla' }).getByText('Editar').click();
    await body(desktop).getByText('Una silla que cojea').waitFor();
    assert.equal(texts().length, 0, 'looking changes nothing');
    await desktop.locator('.desk-cover .article-hero img').evaluate(image => image.decode());
    const { y: top } = await body(desktop).boundingBox();
    assert.ok(top < desktop.viewportSize().height * 0.8, 'the cover pushes the text off the screen');
    const cover = desktop.locator('.desk-cover .article-hero');
    const { width: small } = await cover.boundingBox();
    await desktop.locator('.desk-preview').click();
    assert.ok((await cover.boundingBox()).width > small * 3, 'the preview has the cover as readers will see it');
    await desktop.locator('.desk-preview').click();
    await body(desktop).locator('p').first().click({ position: { x: 1, y: 8 } });
    await desktop.keyboard.type('Corregido. ');
    await saved(desktop);
    assert.match(await desktop.locator('.desk-publish').textContent(), /Publicar\scambios/);
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'Cambios publicados.');
    assert.equal(await article(), `Corregido. ${before}`);
    const file = fs.readFileSync(path.join(demo.work, 'content', texts()[0].file), 'utf8');
    assert.match(file, /^aliases = \["\/blog\/silla\/"\]$/m);
    assert.match(file, /^date = 2026-02-08$/m);
    await reader.context().close();
  });

  await check('withdraws a post and brings it back to the same address', async () => {
    const address = `${origin}/articulos/como-se-encola-una-silla/`;
    const status = async () => (await desktop.request.get(address)).status();
    await visit(desktop, '#articulos-2026-02-08-como-se-encola-una-silla');
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await demo.settled();
    await says(desktop, 'Ya no está en la web.');
    assert.equal(await status(), 404);
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'Publicado.');
    assert.equal(await status(), 200);
    assert.equal(await desktop.locator('.desk-withdraw').textContent(), 'Quitar de la web');
  });

  await check('deletes what he took off the web, with its photos', async () => {
    await visit(desktop, '#crear-articulo');
    await desktop.fill('.desk-title', 'Fiesta privada');
    await desktop.fill('.desk-excerpt', 'Con fotos.');
    await pick(desktop.locator('[data-field="category"]'), 'Taller');
    await body(desktop).fill('Un texto.');
    await desktop.locator('.desk-tools input[type="file"]').setInputFiles(PHOTO);
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    const [photo] = (await (await desktop.request.get(`${origin}/articulos/fiesta-privada/`)).text()).match(/\/images\/articulos\/[\w-]*fiesta-privada\/[\w-]+\.jpg/);
    const status = async () => (await desktop.request.get(origin + photo)).status();
    assert.equal(await status(), 200);
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await says(desktop, 'Ya no está en la web.');
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
    await demo.settled();
    assert.equal(await status(), 404);
    assert.equal(fs.readdirSync(path.join(demo.work, 'content/articulos')).some(name => name.includes('fiesta-privada')), false);
    assert.equal(await desktop.locator('.desk-open', { hasText: 'Fiesta privada' }).count(), 0);
  });

  await check('throws away one of two versions of a text that is off the web, and publishes the other', async () => {
    await newCard(desktop, 'Dos versiones', 'Una entrevista.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    await visit(desktop);
    await desktop.locator('.desk-web summary', { hasText: 'Prensa' }).click();
    await desktop.locator('.desk-web li', { hasText: 'Dos versiones' }).getByText('Editar').click();
    await desktop.locator('.desk-sheet').waitFor();
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await says(desktop, 'Ya no está en la web.');
    await saved(desktop);
    const [name, { bytes }] = [...github.kept].find(([, file]) => file.bytes.includes('Dos versiones'));
    const text = JSON.parse(bytes.toString());
    github.kept.set(name.replace('.json', '-b.json'), { sha: 'b', bytes: Buffer.from(JSON.stringify({ ...text, id: `${text.id}-b`, copy: true })) });
    await visit(desktop, `#${text.id}-b`);
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
    await demo.settled();
    await visit(desktop, `#${text.id}`);
    await desktop.fill('.desk-excerpt', 'La que se queda.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    assert.match(await (await desktop.request.get(`${origin}/prensa/`)).text(), /La que se queda/);
  });

  await check('writes, corrects and takes off a concert, which has no title to type', async () => {
    const field = id => desktop.locator(`.desk-fields [data-field="${id}"]`);
    const page = async name => {
      const answer = await desktop.request.get(`${origin}/conciertos/${name}/`);
      return [answer.status(), await answer.text()];
    };
    await visit(desktop, '#crear-concierto');
    assert.equal(await desktop.locator('.desk-title').isVisible(), false);
    await field('city').fill('Yecla');
    await field('venue').fill('Teatro Concha');
    await pick(field('access'), 'Público');
    await pick(field('time'), '21:30');
    await field('price').fill('12,5 €');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Para publicar falta la fecha');
    await pick(desktop.locator('.desk-sheet [data-field="date"]'), '2030-05-06');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'escribe solo un número, como 12 o 12,50');
    await field('price').fill('12,5');
    await saved(desktop);
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'Publicado.');
    assert.match((await page('yecla-teatro-concha'))[1], /<h1[^>]*>Yecla, Teatro Concha/);
    const read = () => fs.readFileSync(path.join(demo.work, 'content/conciertos/2030-05-06-yecla-teatro-concha.md'), 'utf8');
    assert.match(read(), /^time = "21:30"$/m);
    assert.match(read(), /^price = "12\.5"$/m);
    await field('venue').fill('');
    await pick(field('time'), '');
    await saved(desktop);
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'Cambios publicados.');
    assert.match(read(), /^title = "Yecla"$/m);
    assert.doesNotMatch(read(), /^(time|venue) = /m);
    await visit(desktop);
    await desktop.locator('.desk-web summary', { hasText: 'Conciertos' }).click();
    await desktop.locator('.desk-web li', { hasText: 'Yecla' }).getByText('Editar').click();
    await desktop.waitForFunction(() => document.querySelector('.desk-fields [data-field="city"]')?.value === 'Yecla');
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await demo.settled();
    await says(desktop, 'Ya no está en la web.');
    assert.equal((await page('yecla-teatro-concha'))[0], 404);
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
  });

  await check('chooses in the lists, the calendar and the clock without a mouse', async () => {
    const keys = async (...names) => { for (const name of names) await desktop.keyboard.press(name); };
    const value = id => desktop.locator(`.desk-sheet [data-field="${id}"]`).evaluate(valueOf);
    const focus = id => desktop.locator(`.desk-sheet [data-field="${id}"] .pick-button`).focus();
    const open = () => desktop.locator('.pick-panel:visible').count();
    await visit(desktop, '#crear-concierto');
    await focus('access');
    await keys('Enter', 'ArrowDown', 'ArrowUp', 'End', 'Enter');
    assert.equal(await value('access'), 'Privado');
    await keys('p', 'Enter');
    assert.equal(await value('access'), 'Público', 'a letter goes to the next one that starts with it');
    await keys('ArrowDown', 'Home', 'Escape');
    assert.equal(await value('access'), 'Público', 'leaving changes nothing');
    await pick(desktop.locator('.desk-sheet [data-field="date"]'), '2031-01-31');
    await focus('date');
    await keys('Enter', 'PageDown', 'Enter');
    assert.equal(await value('date'), '2031-02-28', 'a month later stays in the month');
    await keys('Enter', 'Shift+PageDown', 'Home', 'ArrowLeft', 'ArrowDown', 'Enter');
    assert.equal(await value('date'), '2032-02-29');
    await focus('time');
    await keys('Enter', 'ArrowDown', 'ArrowRight', 'Enter', 'Tab', 'End', 'Space');
    assert.equal(await value('time'), '19:55');
    await keys('Enter', 'Tab', 'Tab', 'Tab', 'Tab');
    assert.equal(await open(), 0, 'it closes when the focus leaves it');
    await focus('date');
    await keys('Enter');
    assert.equal(await open(), 1);
    await desktop.locator('.desk-card-name').click();
    assert.equal(await open(), 0, 'a press outside closes it');
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
  });

  await check('opens what the controls would not write, and leaves it as it is', async () => {
    const field = id => desktop.locator(`.desk-sheet [data-field="${id}"]`);
    const shows = (id, words) => field(id).locator('.pick-button').textContent().then(text => assert.equal(text, words));
    fs.writeFileSync(path.join(demo.work, 'content/conciertos/a-mano.md'), '+++\ntitle = "Jumilla"\ndate = 2024-05-06T10:00:00Z\n[extra]\ncity = "Jumilla"\naccess = "Público"\ntime = "21:37"\nprice = "7.25"\n+++\n');
    await demo.rebuild();
    await visit(desktop, '#conciertos-a-mano');
    await field('price').waitFor();
    await shows('date', '6 de mayo de 2024');
    await shows('time', '21:37');
    assert.equal(await field('price').inputValue(), '7,25');
    await field('date').locator('.pick-button').click();
    assert.equal(await field('date').locator('[aria-selected="true"]').getAttribute('data-day'), '2024-05-06');
    await desktop.keyboard.press('Escape');
    await field('time').locator('.pick-button').click();
    await field('time').getByText('Listo').click();
    assert.equal(await desktop.locator('.desk-discard').isVisible(), false, 'looking is not changing');
    await desktop.locator('.desk-fields span', { hasText: 'Hora' }).click();
    await field('time').getByText('20', { exact: true }).first().click();
    await shows('time', '20:37');
    await field('time').getByText('Quitar').click();
    await shows('time', 'Elige la hora');
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
  });

  await check('asks for the description of a photo until he writes it', async () => {
    await visit(desktop, '#crear-articulo');
    await desktop.locator('.desk-tools input[type="file"]').setInputFiles(PHOTO);
    const photo = desktop.locator('.desk-photo[data-state="ready"]');
    const label = photo.getByText('Sin descripción');
    await label.waitFor();
    await photo.locator('img').click();
    assert.equal(await label.isVisible(), false, 'the field takes the place of the words');
    await photo.locator('.desk-photo-alt').fill('Un patio con sombra');
    await desktop.locator('.desk-title').click();
    assert.equal(await label.count(), 0);
    await saved(desktop);
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
  });

  await check('says in plain words what a text needs', async () => {
    await newCard(desktop, '¿?', 'Una entrevista.');
    assert.equal(await desktop.locator('.desk-writing').isVisible(), false);
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'El título debe contener letras o números.');
    assert.equal(await desktop.locator('.desk-withdraw').isVisible(), false, 'a text that never was on the site cannot be taken off it');
    assert.equal(await desktop.locator('.desk-discard').textContent(), 'Borrar borrador');
    await desktop.fill('.desk-title', 'Una entrevista');
    await desktop.locator('.desk-publish').click();
    await demo.settled();
    await says(desktop, 'Publicado.');
    assert.equal((await desktop.request.get(`${origin}/prensa/una-entrevista/`)).status(), 200);
  });

  await check('looks again at what it could not see on the web', async () => {
    await newCard(desktop, 'Sin comprobar', 'Una entrevista.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await says(desktop, 'Ya no está en la web.');
    await saved(desktop);
    const [name, { bytes }] = [...github.kept].find(([, file]) => file.bytes.includes('Sin comprobar'));
    const text = JSON.parse(bytes.toString());
    const isUnseen = () => JSON.parse(github.kept.get(name).bytes.toString()).result.isUnseen;
    text.result.isUnseen = true;
    github.kept.set(name, { sha: 'unseen', bytes: Buffer.from(JSON.stringify(text)) });
    await visit(desktop, `#${text.id}`);
    await says(desktop, 'Ya no está en la web.');
    for (let left = 50; left && isUnseen(); left -= 1) await desktop.waitForTimeout(100);
    assert.equal(isUnseen(), undefined);
  });

  await check('a copy whose post is gone from the site can still be thrown away', async () => {
    await newCard(desktop, 'Borrada a mano', 'Una entrevista.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    await saved(desktop);
    const id = await desktop.evaluate(() => location.hash);
    const folder = path.join(demo.work, 'content/prensa');
    fs.rmSync(path.join(folder, fs.readdirSync(folder).find(name => name.includes('borrada-a-mano'))));
    await demo.rebuild();
    await visit(desktop, id);
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
    await desktop.locator('.desk-home').waitFor();
    assert.equal(await desktop.locator('.desk-open', { hasText: 'Borrada a mano' }).count(), 0);
  });

  await check('leaves no old page in the browser', async () => {
    // Playwright keeps nothing in a context that watches its requests, as the others do.
    const context = await browser.newContext();
    const own = await context.newPage();
    own.setDefaultTimeout(8000);
    const list = async () => {
      await own.goto(`${origin}/prensa/`);
      return own.locator('main').innerText();
    };
    await own.goto(`${origin}/`);
    assert.doesNotMatch(await list(), /Sin copia vieja/);
    await newCard(own, 'Sin copia vieja', 'Una entrevista.');
    await own.locator('.desk-publish').click();
    await says(own, 'Publicado.');
    assert.match(await list(), /Sin copia vieja/);
    await own.goBack();
    await says(own, 'Publicado.');
    await confirm(own, '.desk-withdraw', 'Sí, quitar de la web');
    await says(own, 'Ya no está en la web.');
    assert.doesNotMatch(await list(), /Sin copia vieja/);
    await context.close();
  });
});
