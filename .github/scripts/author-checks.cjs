// The author's page from end to end, as he uses it: against the GitHub of author-demo.cjs, with the real scripts and real builds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, overflows, runChecks } = require('./browser-tools.cjs');

const PHOTO = path.join(__dirname, '../../static/images/sando-homepage.jpeg');
const shots = process.env.SCREENSHOT_DIR;

runChecks(async () => {
  const demo = await startDemo({ delay: 50 });
  const { github, origin } = demo;
  const browser = await openBrowser();
  const errors = [];

  async function device(options = { viewport: { width: 1280, height: 900 } }) {
    const context = await browser.newContext(options);
    await context.route(url => url.origin !== origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  }
  const ready = page => page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent === '');
  const visit = async (page, hash = '') => {
    await page.goto('about:blank');
    await page.goto(`${origin}/escribir/${hash}`);
    await ready(page);
  };
  const saved = page => page.waitForFunction(() => document.querySelector('.desk-saved').textContent === 'Guardado');
  const says = (page, words) => page.waitForFunction(text => document.querySelector('.desk-message').textContent.includes(text), words);
  const body = page => page.locator('.desk-body .ProseMirror');
  const texts = () => [...github.kept].filter(([name]) => name.startsWith('textos/')).map(([, { bytes }]) => JSON.parse(bytes));
  const confirm = async (page, button, words) => {
    await page.locator(button).click();
    assert.equal(await page.locator(button).textContent(), words);
    await page.waitForTimeout(750);
    await page.locator(button).click();
  };
  const newCard = async (page, title, summary) => {
    await visit(page, '#nueva-publicacion');
    await page.fill('.desk-title', title);
    await page.fill('.desk-excerpt', summary);
    await page.fill('[data-field="source"]', 'El Noroeste');
    await page.fill('[data-field="url"]', 'https://example.com/entrevista');
  };
  const picture = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
  async function check(name, run) {
    const from = Date.now();
    await run();
    console.log(`  ${name} (${Date.now() - from} ms)`);
  }

  try {
    const desktop = await device();
    const phone = await device({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    await check('writes an article with photos and finds it on another device', async () => {
      await visit(desktop);
      await desktop.locator('.desk-new a').first().click();
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'falta el título, el resumen y la categoría');
      await desktop.keyboard.type('La casa de los Góngora');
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
      if (await desktop.evaluate(() => CSS.supports('appearance', 'base-select'))) {
        await category.click();
        await desktop.locator('option', { hasText: 'Patrimonio' }).click();
      } else {
        await category.selectOption('Patrimonio');
      }
      assert.equal(await category.inputValue(), 'Patrimonio');
      await desktop.locator('.desk-cover .article-hero img').evaluate(image => image.decode());
      await saved(desktop);
      await picture(desktop, 'write');
      await visit(phone);
      await phone.locator('.desk-open').getByText('La casa de los Góngora').click();
      assert.equal(await body(phone).locator('strong').textContent(), 'negrita');
      await phone.locator('.desk-photo img').evaluate(image => image.decode());
      assert.equal(await overflows(phone), false);
      await picture(phone, 'write-phone');
    });

    await check('publishes it, and readers see what he saw', async () => {
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Tarda unos 2 minutos');
      await demo.settled();
      await says(desktop, 'Publicado.');
      const [{ sent, issue }] = texts();
      assert.equal(sent.action, 'publish');
      assert.equal(github.issues.find(({ number }) => number === issue).state, 'closed');
      const reader = await device();
      await reader.goto(await desktop.locator('.desk-message a.btn').getAttribute('href'));
      assert.equal(await reader.locator('.article-page h1').textContent(), 'La casa de los Góngora');
      assert.deepEqual((await reader.locator('.article-body p').allTextContents()).map(text => text.trim()).filter(Boolean),
        ['Primer párrafo.', 'El patio, con negrita y {{ llaves }}.', 'Este texto va al lado de la foto.']);
      for (const photo of await reader.locator('.article-hero img, .article-body .media-left img').all()) await photo.evaluate(image => image.decode());
      assert.equal(await reader.locator('.article-hero img').count(), 1, 'the first photo is the cover');
      assert.equal((await reader.content()).includes('fco-sandoval-gomez-anexo'), false, 'nothing names the private repository');
      await reader.context().close();
      await visit(desktop);
      await desktop.locator('.desk-web').getByText('La casa de los Góngora').waitFor();
      await desktop.waitForFunction(() => !document.querySelector('.desk-empty').hidden);
      assert.equal(texts().length, 0, 'what is on the site leaves the desk');
    });

    await check('corrects an old post without losing anything of it', async () => {
      const old = 'articulos/san-miniato-al-monte-una-maravilla-no-tan-visitada-en-florencia/';
      const reader = await device();
      const article = async () => {
        await reader.goto(`${origin}/${old}?${Math.random()}`);
        return (await reader.locator('.article-body').innerText()).replace(/\s+/g, ' ');
      };
      const before = await article();
      await desktop.locator('.desk-web li', { hasText: 'San Miniato' }).getByText('Editar').click();
      await body(desktop).getByText('San Miniato al Monte es una basílica').waitFor();
      assert.equal(texts().length, 0, 'looking changes nothing');
      await body(desktop).locator('p').first().click({ position: { x: 1, y: 8 } });
      await desktop.keyboard.type('Corregido. ');
      await saved(desktop);
      assert.match(await desktop.locator('.desk-publish').textContent(), /Publicar\scambios/);
      await desktop.locator('.desk-publish').click();
      await demo.settled();
      await says(desktop, 'Publicado.');
      assert.equal(await article(), `Corregido. ${before}`);
      const file = fs.readFileSync(path.join(demo.work, 'content', texts()[0].file), 'utf8');
      assert.match(file, /^aliases = \["\/en\//m);
      assert.match(file, /^date = 2026-02-08$/m);
      await reader.context().close();
    });

    await check('withdraws it and brings it back to the same address', async () => {
      const address = `${origin}/articulos/san-miniato-al-monte-una-maravilla-no-tan-visitada-en-florencia/`;
      const status = async () => (await desktop.request.get(address)).status();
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
      assert.equal((await desktop.request.get(`${origin}/publicaciones/una-entrevista/`)).status(), 200);
    });

    await check('keeps what he types while it is being sent, and sends it once', async () => {
      const before = github.issues.length;
      await newCard(desktop, 'Con prisa', 'Primera frase.');
      await saved(desktop);
      await visit(phone);
      github.wait = 400;
      await desktop.locator('.desk-publish').click();
      await desktop.waitForFunction(() => document.querySelector('.desk-message').textContent === 'Enviando…');
      await desktop.waitForTimeout(500);
      await desktop.fill('.desk-excerpt', 'Primera frase. Y otra que llega tarde.');
      await desktop.evaluate(() => document.querySelector('.desk-publish').click());
      await says(desktop, 'Tarda unos 2 minutos');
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
      await says(phone, 'Publicado.');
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
      await says(desktop, 'Tarda unos 2 minutos');
      await desktop.waitForTimeout(400);
      await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await says(phone, 'Tarda unos 2 minutos');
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
      const row = desktop.locator('.desk-web li', { hasText: 'Pluribus' });
      await row.getByText('Editar').click();
      await desktop.waitForFunction(() => document.querySelector('.desk-title').value.includes('Pluribus'));
      github.wait = 500;
      await confirm(desktop, '.desk-withdraw', 'Sí, quitar de la web');
      await desktop.locator('.desk-back').click();
      await row.getByText('Editar').click();
      await says(desktop, 'Tarda unos 2 minutos');
      github.wait = 0;
      await demo.settled();
      await says(desktop, 'Ya no está en la web.');
      assert.equal(github.issues.length, before + 1);
    });

    await check('opens the last text he asked for, however slow the first one is', async () => {
      await visit(desktop);
      github.wait = 700;
      await desktop.evaluate(() => { location.hash = 'articulos-2026-02-01-san-miniato-al-monte-una-maravilla-no-tan-visitada-en-florencia'; });
      await desktop.waitForTimeout(100);
      await desktop.evaluate(() => { location.hash = 'nuevo-articulo'; });
      await desktop.fill('.desk-title', 'El que quiere');
      await desktop.waitForTimeout(1000);
      github.wait = 0;
      assert.equal(await desktop.inputValue('.desk-title'), 'El que quiere');
      await saved(desktop);
    });

    await check('starts a new text empty, whatever was open before', async () => {
      await visit(desktop, '#articulos-2026-02-01-san-miniato-al-monte-una-maravilla-no-tan-visitada-en-florencia');
      await desktop.locator('.desk-cover .article-hero').waitFor();
      await desktop.evaluate(() => { location.hash = 'nuevo-articulo'; });
      await desktop.waitForFunction(() => document.querySelector('.desk-title').value === '');
      assert.equal(await desktop.locator('.desk-cover .article-hero').isVisible(), false, 'the cover of the other text stays behind');
      assert.equal((await body(desktop).textContent()).trim(), '');
      for (const field of await desktop.locator('.desk-sheet [data-field]').all()) assert.equal(await field.inputValue(), '');
    });

    await check('keeps a photo in the text he adds it to, however soon he leaves', async () => {
      await visit(desktop, '#nuevo-articulo');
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
      await desktop.evaluate(() => { location.hash = 'nuevo-trabajo'; });
      await desktop.waitForFunction(hash => ![hash, '#nuevo-trabajo'].includes(location.hash), first);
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
      const [name, file] = [...github.kept].find(([, { bytes }]) => bytes.includes('El que quiere'));
      const text = JSON.parse(file.bytes);
      const lost = `https://github.com/${demo.drafts}/raw/borradores/fotos/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`;
      Object.assign(text.fields, { description: 'Algo.', category: 'Patrimonio', image: lost, content: `Texto.\n\n![](${lost})` });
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
      await visit(desktop, '#nuevo-articulo');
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
      await visit(phone, '#nuevo-articulo');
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
      await visit(desktop, '#nuevo-articulo');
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
      await phone.locator('.desk-open').getByText('Sin cobertura').click();
      const discard = phone.locator('.desk-discard');
      await discard.dblclick();
      assert.equal(await discard.textContent(), 'Sí, borrar', 'a double click is one press');
      await phone.waitForTimeout(750);
      await discard.click();
      await phone.locator('.desk-home').waitFor();
      assert.ok(!texts().some(text => text.fields.title === 'Sin cobertura'));
      await picture(phone, 'desk-phone');
    });

    await check('shows galleries and videos of old works, and finds a post', async () => {
      await visit(phone);
      await phone.fill('#desk-find', 'san juan');
      await phone.locator('.desk-web li:visible', { hasText: 'Casa Museo' }).getByText('Editar').click();
      await body(phone).locator('.gallery-grid img').first().waitFor();
      assert.equal(await body(phone).locator('.media-block').count(), 4);
      assert.equal(await overflows(phone), false);
    });

    // Safari reports as errors the requests that a change of page cuts short.
    assert.deepEqual(errors.filter(error => !error.includes('due to access control checks')), []);
    console.log('Author checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
