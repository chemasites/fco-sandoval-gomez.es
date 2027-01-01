// The author's page from end to end, as he uses it: against the GitHub of author-demo.cjs, with the real scripts and real builds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, overflows, pick, runChecks } = require('./browser-tools.cjs');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');
const shots = process.env.SCREENSHOT_DIR;

runChecks(async () => {
  const demo = await startDemo({ delay: 50, fixture: true });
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
  const ready = page => page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent !== 'Cargando…');
  const visit = async (page, hash = '') => {
    await page.goto('about:blank');
    await page.goto(`${origin}/admin/${hash}`);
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
    await visit(page, '#crear-enlace');
    await page.fill('.desk-title', title);
    await page.fill('.desk-excerpt', summary);
    await page.fill('[data-field="source"]', 'El Noroeste');
    await page.fill('[data-field="url"]', 'https://example.com/entrevista');
  };
  const valueOf = field => field.value;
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
      await picture(desktop, 'write');
      await visit(phone);
      await phone.locator('.desk-open').getByText('La casa del molino').click();
      assert.equal(await body(phone).locator('strong').textContent(), 'negrita');
      await phone.locator('.desk-photo img').evaluate(image => image.decode());
      assert.equal(await overflows(phone), false);
      await picture(phone, 'write-phone');
    });

    await check('publishes it, and readers see what he saw', async () => {
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Suele tardar cerca de un minuto');
      await demo.settled();
      await says(desktop, 'Publicado.');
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
      await desktop.waitForFunction(() => !document.querySelector('.desk-empty').hidden);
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
      await desktop.locator('.desk-web li', { hasText: 'encola una silla' }).getByText('Editar').click();
      await body(desktop).getByText('Una silla que cojea').waitFor();
      assert.equal(texts().length, 0, 'looking changes nothing');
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

    await check('withdraws it and brings it back to the same address', async () => {
      const address = `${origin}/articulos/como-se-encola-una-silla/`;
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
      fs.writeFileSync(path.join(demo.work, 'content/conciertos/a-mano.md'), '+++\ntitle = "Jumilla"\ndate = 2024-05-06T10:00:00Z\n[extra]\ncity = "Jumilla"\naccess = "Público"\ntime = "21:37"\nprice = "7.25"\n+++\n');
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
      const [name, file] = [...github.kept].find(([, { bytes }]) => bytes.includes('El que quiere'));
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

    // Safari reports as errors the requests that a change of page cuts short.
    assert.deepEqual(errors.filter(error => !error.includes('due to access control checks')), []);
    console.log('Author checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
