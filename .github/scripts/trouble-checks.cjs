// What goes wrong while he writes: slow answers, two devices at once, no connection, photos that do not arrive, a text from Word.
const assert = require('node:assert/strict');
const path = require('node:path');
const { overflows } = require('./browser-tools.cjs');
const { PHONE, runPanelChecks } = require('./panel-tools.cjs');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');

runPanelChecks(async ({ body, check, confirm, demo, device, github, newCard, origin, saved, says, texts, valueOf, visit }) => {
  const [desktop, phone] = await Promise.all([device(), device(PHONE)]);
  await check('keeps what he types while it is being sent, and sends it once', async () => {
    const before = github.issues.length;
    await newCard(desktop, 'Con prisa', 'Primera frase.');
    await saved(desktop);
    await visit(phone);
    github.wait = 400;
    await desktop.locator('.desk-publish').click();
    await desktop.waitForFunction(() => document.querySelector('.desk-message p')?.textContent === 'Enviando…');
    await desktop.waitForTimeout(500);
    await desktop.fill('.desk-excerpt', 'Primera frase. Y otra que llega tarde.');
    await desktop.evaluate(() => document.querySelector('.desk-publish').click());
    await says(desktop, 'Suele tardar cerca de un minuto');
    github.wait = 0;
    await demo.settled();
    await desktop.waitForFunction(() => /Publicar\scambios/.test(document.querySelector('.desk-publish').textContent));
    assert.equal(github.issues.length, before + 1, 'one text, one publication');
    await saved(desktop);
    await visit(desktop);
    await desktop.locator('.desk-open').getByText('Con cambios sin publicar').waitFor();
    await desktop.locator('.desk-open').getByText('Con prisa').click();
    await desktop.waitForFunction(() => document.querySelector('.desk-excerpt').value === 'Primera frase. Y otra que llega tarde.');

    // The phone still shows the list from before: it must not publish the same text as new.
    await phone.locator('.desk-open').getByText('Con prisa').click();
    await phone.waitForFunction(() => document.querySelector('.desk-excerpt').value.includes('llega tarde'));
    await phone.locator('.desk-publish').click();
    await demo.settled();
    await says(phone, 'Cambios publicados.');
    assert.equal(github.issues.length, before + 1);

    // The desktop has it open; the phone loads the list again, which takes the published text off the drafts.
    await visit(phone);
    await phone.waitForFunction(() => !document.querySelector('.desk-open').textContent.includes('Con prisa'));
    await desktop.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await desktop.waitForFunction(() => /se ha publicado o se ha borrado en otro dispositivo/.test(document.querySelector('.desk-notice').textContent));
    assert.equal(await desktop.locator('.desk-home').isVisible(), true);
  });

  await check('ends well on both devices when one of them publishes', async () => {
    await newCard(desktop, 'A cuatro manos', 'Una entrevista.');
    await saved(desktop);
    await visit(phone);
    await phone.locator('.desk-open').getByText('A cuatro manos').click();
    await phone.waitForFunction(() => document.querySelector('.desk-title').value === 'A cuatro manos');
    github.delay = 1200;
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Suele tardar cerca de un minuto');
    await desktop.waitForTimeout(400);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await says(phone, 'Suele tardar cerca de un minuto');
    await demo.settled();
    github.delay = 50;
    await says(desktop, 'Publicado.');
    await says(phone, 'Publicado.');
    await saved(desktop);
    await saved(phone);
    await phone.waitForTimeout(600);
    assert.equal(texts().filter(text => text.fields.title === 'A cuatro manos').length, 1, 'nobody typed, so there is one version');
  });

  await check('goes on with a text he comes back to while it is being sent', async () => {
    const before = github.issues.length;
    await visit(desktop);
    const row = desktop.locator('.desk-web li', { hasText: 'huele así' });
    await row.getByText('Editar').click();
    await desktop.waitForFunction(() => document.querySelector('.desk-title').value.includes('huele así'));
    github.wait = 500;
    await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
    await desktop.locator('.desk-back').click();
    await row.getByText('Editar').click();
    await says(desktop, 'Suele tardar cerca de un minuto');
    github.wait = 0;
    await demo.settled();
    await says(desktop, 'Ya no está en la web.');
    assert.equal(github.issues.length, before + 1);
  });

  await check('opens the last text he asked for, however slow the first one is', async () => {
    await visit(desktop);
    github.wait = 700;
    await desktop.evaluate(() => { location.hash = 'articulos-2026-02-08-como-se-encola-una-silla'; });
    await desktop.waitForTimeout(100);
    await desktop.evaluate(() => { location.hash = 'crear-articulo'; });
    await desktop.fill('.desk-title', 'El que quiere');
    await desktop.waitForTimeout(1000);
    github.wait = 0;
    assert.equal(await desktop.inputValue('.desk-title'), 'El que quiere');
    await saved(desktop);
  });

  await check('starts a new text empty, whatever was open before', async () => {
    await visit(desktop, '#articulos-2026-02-08-como-se-encola-una-silla');
    await desktop.locator('.desk-cover .article-hero').waitFor();
    await desktop.evaluate(() => { location.hash = 'crear-articulo'; });
    await desktop.waitForFunction(() => document.querySelector('.desk-title').value === '');
    assert.equal(await desktop.locator('.desk-cover .article-hero').isVisible(), false, 'the cover of the other text stays behind');
    assert.equal((await body(desktop).textContent()).trim(), '');
    for (const field of await desktop.locator('.desk-sheet [data-field]').all()) assert.equal(await field.evaluate(valueOf), '');
  });

  await check('keeps a photo in the text he adds it to, however soon he leaves', async () => {
    await visit(desktop, '#crear-articulo');
    await desktop.evaluate(() => {
      const { decode } = HTMLImageElement.prototype;
      HTMLImageElement.prototype.decode = async function slow() {
        await new Promise(done => setTimeout(done, 300));
        return decode.call(this);
      };
    });
    const first = await desktop.evaluate(() => location.hash);
    await desktop.locator('.desk-tools input[type="file"]').setInputFiles(PHOTO);
    assert.equal(await desktop.locator('.desk-photo').getByText('Subiendo…').isVisible(), true, 'it shows at once');
    await desktop.locator('.desk-cover input').setInputFiles(PHOTO);
    await desktop.evaluate(() => { location.hash = 'crear-proyecto'; });
    await desktop.waitForFunction(hash => ![hash, '#crear-proyecto'].includes(location.hash), first);
    await desktop.waitForTimeout(900);
    assert.equal(await desktop.locator('.desk-photo').count(), 0);
    assert.equal(await desktop.locator('.desk-uncover').isVisible(), false);
    await desktop.evaluate(hash => { location.hash = hash; }, first);
    await desktop.locator('.desk-photo[data-state="ready"] img').evaluate(image => image.decode());
    await desktop.locator('.desk-cover .article-hero img').evaluate(image => image.decode());
    assert.equal(await desktop.locator('.desk-uncover').isVisible(), true);
    await desktop.locator('.desk-cover input').setInputFiles({ name: 'foto.heic', mimeType: 'image/heic', buffer: Buffer.from('foto') });
    await desktop.locator('.desk-cover-note').getByText('No se puede leer esta foto').waitFor();
    await desktop.locator('.desk-discard').click();
    await desktop.waitForTimeout(750);
    await desktop.locator('.desk-discard').click();
    await desktop.locator('.desk-home').waitFor();
  });

  await check('says when a photo never arrived, and does not publish without it', async () => {
    await visit(desktop, '#crear-articulo');
    await desktop.fill('.desk-title', 'Sin su foto');
    await saved(desktop);
    const [name, file] = [...github.kept].find(([, { bytes }]) => bytes.includes('Sin su foto'));
    const text = JSON.parse(file.bytes);
    const lost = `https://github.com/${demo.drafts}/raw/main/fotos/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`;
    Object.assign(text.fields, { description: 'Algo.', category: 'Oficio', image: lost, content: `Texto.\n\n![](${lost})` });
    github.kept.set(name, { sha: 'other', bytes: Buffer.from(JSON.stringify(text)) });
    await visit(desktop, `#${text.id}`);
    for (const place of ['.desk-photo', '.desk-cover-note']) await desktop.locator(place).getByText('Esta foto no se llegó a subir').waitFor();
    assert.equal(await desktop.locator('.desk-cover .article-hero').isVisible(), false, 'no empty frame where the cover goes');
    const before = github.issues.length;
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Hay una foto sin subir');
    assert.equal(github.issues.length, before);
  });

  await check('keeps both versions when two devices change the same text', async () => {
    await visit(desktop, '#crear-articulo');
    await desktop.fill('.desk-title', 'Dos manos');
    await saved(desktop);
    await visit(phone);
    await phone.locator('.desk-open').getByText('Dos manos').click();
    await phone.fill('.desk-excerpt', 'Desde el móvil.');
    await saved(phone);
    await desktop.fill('.desk-excerpt', 'Desde el ordenador.');
    await says(desktop, 'Se han guardado las dos versiones');
    await saved(desktop);
    assert.equal(await desktop.inputValue('.desk-excerpt'), 'Desde el ordenador.');
    assert.deepEqual(texts().filter(text => text.fields.title.startsWith('Dos manos')).map(text => text.fields.description).sort(), ['Desde el móvil.', 'Desde el ordenador.']);
  });

  await check('keeps writing without a connection and saves when it is back', async () => {
    await visit(phone, '#crear-articulo');
    github.online = false;
    await phone.fill('.desk-title', 'Sin cobertura');
    await phone.waitForFunction(() => document.querySelector('.desk-saved').textContent.startsWith('Sin conexión'));
    await phone.goto('about:blank');
    github.online = true;
    await visit(phone);
    await phone.locator('.desk-open').getByText('Sin cobertura').waitFor();
    for (let left = 50; left && !texts().some(text => text.fields.title === 'Sin cobertura'); left -= 1) await phone.waitForTimeout(100);
    assert.ok(texts().some(text => text.fields.title === 'Sin cobertura'));
  });

  await check('takes a text from Word clean, and says that its photos stay behind', async () => {
    const word = '<p class=MsoNormal><b>Uno</b> y dos<o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p><p class=MsoListParagraph>·<span>&nbsp;&nbsp;&nbsp; </span>Teja</p><p class=MsoListParagraph>·<span>&nbsp;&nbsp;&nbsp; </span>Cal</p><p class=MsoNormal><img src="file:///C:/foto.png"></p>';
    await visit(desktop, '#crear-articulo');
    await body(desktop).click();
    await body(desktop).evaluate((sheet, html) => {
      const clipboard = new DataTransfer();
      clipboard.setData('text/html', html);
      const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(paste, 'clipboardData', { value: clipboard });
      sheet.dispatchEvent(paste);
    }, word);
    await says(desktop, 'Las fotos no se copian al pegar');
    assert.deepEqual((await body(desktop).locator('p').allTextContents()).filter(Boolean), ['Uno y dos', 'Teja', 'Cal']);
    assert.equal(await body(desktop).locator('li').count(), 2);
    await saved(desktop);
  });

  await check('deletes a text only after asking twice', async () => {
    await visit(phone, '#crear-articulo');
    await phone.fill('.desk-title', 'Para borrar');
    await saved(phone);
    const discard = phone.locator('.desk-discard');
    await discard.dblclick();
    assert.equal(await discard.textContent(), 'Sí, borrar', 'a double click is one press');
    await phone.waitForTimeout(750);
    await discard.click();
    await phone.locator('.desk-home').waitFor();
    assert.ok(!texts().some(text => text.fields.title === 'Para borrar'));
  });

  await check('shows galleries and videos of old works, and finds a post', async () => {
    await visit(phone);
    await phone.fill('#desk-find', 'biblioteca escuela');
    await phone.locator('.desk-web li:visible', { hasText: 'La biblioteca' }).getByText('Editar').click();
    await body(phone).locator('.gallery-grid img').first().waitFor();
    assert.equal(await body(phone).locator('.media-block').count(), 1);
    // That photo is 900 pixels wide.
    const work = await (await phone.request.get(`${origin}/proyectos/la-biblioteca-de-la-escuela/`)).text();
    const widths = name => work.match(/srcset="[^"]*"/g).filter(sizes => sizes.includes(name)).map(sizes => sizes.match(/\d+w/g).join(' '));
    assert.deepEqual([widths('biblioteca-3'), widths('biblioteca-2')], [['400w 600w 800w 900w'], ['400w 600w 800w 1200w']], 'no photo is enlarged');
    assert.equal(await overflows(phone), false);
  });

  await check('opens a post only when it knows of his changes to it, and a new text at once', async () => {
    const id = '#articulos-2026-02-08-como-se-encola-una-silla';
    await visit(desktop, id);
    await desktop.fill('.desk-excerpt', 'Un resumen sin publicar.');
    await saved(desktop);
    github.wait = 800;
    await phone.goto('about:blank');
    await phone.goto(`${origin}/admin/`);
    assert.equal(await phone.locator('.desk-notice').textContent(), 'Cargando…');
    await phone.evaluate(hash => { location.hash = hash; }, id);
    await phone.locator('.desk-sheet').waitFor();
    assert.equal(await phone.inputValue('.desk-excerpt'), 'Un resumen sin publicar.');
    github.wait = 3000;
    await phone.goto('about:blank');
    await phone.goto(`${origin}/admin/`);
    await phone.locator('.desk-new a').first().click();
    await phone.locator('.desk-sheet').waitFor();
    assert.equal(await phone.locator('.desk-notice').textContent(), 'Cargando…', 'it did not wait for the drafts');
    await phone.locator('.desk-back').click();
    github.wait = 0;
    await visit(desktop, id);
    await confirm(desktop, '.desk-discard', 'Sí, borrar');
  });

  await check('says so when the page does not load whole', async () => {
    const broken = await device();
    await broken.route(/admin\/markdown\.js/, route => route.abort());
    await broken.goto(`${origin}/admin/`);
    await broken.locator('.desk-notice', { hasText: 'no se ha cargado bien' }).waitFor();
  });

  await check('puts a link where he is, however he writes the address', async () => {
    // The page glides to its place.
    const still = () => desktop.evaluate(() => new Promise(done => {
      let last = scrollY;
      let frames = 0;
      const look = () => {
        frames = scrollY === last ? frames + 1 : 0;
        last = scrollY;
        if (frames > 9) done(last);
        else requestAnimationFrame(look);
      };
      look();
    }));
    // With the mouse, as he does: a click of Playwright may move the page by itself when it tries again.
    const pressLink = async () => {
      await still();
      const { x, y, width, height } = await desktop.locator('[data-run="link"]').boundingBox();
      await desktop.mouse.click(x + width / 2, y + height / 2);
    };
    await visit(desktop, '#crear-articulo');
    await body(desktop).fill(`${'Una línea.\n'.repeat(80)}El taller`);
    await body(desktop).locator('p').last().click();
    await desktop.keyboard.press('End');
    for (let left = 6; left; left -= 1) await desktop.keyboard.press('Shift+ArrowLeft');
    const link = desktop.locator('.desk-link');
    await pressLink();
    const before = await still();
    assert.ok(before > 500, 'he is at the end of the text');
    assert.equal(await link.evaluate(form => form.getBoundingClientRect().bottom < innerHeight && form.getBoundingClientRect().top > 0), true);
    await desktop.keyboard.press('Escape');
    assert.equal(await link.isVisible(), false);
    await pressLink();
    await desktop.keyboard.type('www.ejemplo.es');
    await desktop.keyboard.press('Enter');
    assert.equal(await body(desktop).locator('a').getAttribute('href'), 'https://www.ejemplo.es');
    assert.ok(Math.abs(await still() - before) < 200, 'the page has not moved');
    await desktop.locator('[data-run="undo"]').click();
    assert.equal(await body(desktop).locator('a').count(), 0);
    await desktop.locator('[data-run="redo"]').click();
    assert.equal(await body(desktop).locator('a').count(), 1);
    assert.equal(await desktop.locator('[data-run="redo"]').isVisible(), false, 'there is nothing more to bring back');
    await visit(desktop, '#crear-enlace');
    await desktop.fill('[data-field="url"]', 'ejemplo.es/nota');
    await desktop.fill('[data-field="source"]', 'El Noroeste');
    assert.equal(await desktop.inputValue('[data-field="url"]'), 'https://ejemplo.es/nota');
  });

  await check('asks only for what is still missing', async () => {
    await visit(phone, '#crear-enlace');
    await phone.locator('.desk-publish').click();
    await says(phone, 'Para publicar falta el título, el resumen');
    await phone.fill('.desk-title', 'Una nota');
    await says(phone, 'Para publicar falta el resumen');
    await phone.fill('.desk-excerpt', 'Un resumen.');
    await phone.fill('[data-field="source"]', 'El Noroeste');
    await phone.fill('[data-field="url"]', 'https://example.com');
    await phone.locator('.desk-message').waitFor({ state: 'hidden' });
    await saved(phone);
    await visit(phone);
    const words = await phone.locator('.desk-open li', { hasText: 'Una nota' }).locator('p').boundingBox();
    await phone.touchscreen.tap(words.x + 20, words.y + words.height / 2);
    await phone.locator('.desk-sheet').waitFor();
  });
});
