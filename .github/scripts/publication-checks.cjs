// What he sees from the press of "Publicar" until readers have it: each step, a web that is slow to change, and a deploy that
// fails. Apart from author-checks.cjs, so they run at once.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, runChecks } = require('./browser-tools.cjs');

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
  const picture = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
  async function check(name, run) {
    const from = Date.now();
    await run();
    console.log(`  ${name} (${Date.now() - from} ms)`);
  }

  try {
    const desktop = await device();
    const phone = await device({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    await check('shows each step when it happens, and says that it is on the web when it is', async () => {
      const step = words => desktop.waitForFunction(text => document.querySelector('.desk-step')?.textContent === text, words);
      const shown = () => desktop.locator('.desk-message').textContent();
      const title = desktop.locator('.desk-title');
      // Meanwhile, on the phone, one press of the two that it takes.
      const withdraw = phone.locator('.desk-withdraw');
      await visit(phone, '#articulos-2026-02-08-como-se-encola-una-silla');
      await withdraw.click();
      await newCard(desktop, 'Paso a paso', 'Una entrevista.');
      Object.assign(github, { wait: 300, delay: 900, upload: 900, lag: 1500 });
      await desktop.locator('.desk-publish').click();
      await step('Paso 1 de 4: enviar.');
      github.wait = 0;
      await step('Paso 2 de 4: preparar la página.');
      await step('Paso 3 de 4: subir a la web.');
      assert.equal(await desktop.locator('.desk-steps [data-state="done"]').count(), 2);
      await picture(desktop, 'steps');
      await demo.settled();
      await desktop.waitForTimeout(700);
      assert.doesNotMatch(await shown(), /Publicado/, 'the deploy has ended and readers still see the old web');
      await says(desktop, 'Publicado. Ya se puede ver en la web.');
      assert.equal((await desktop.request.get(`${origin}/prensa/paso-a-paso/`)).status(), 200);
      assert.equal(await desktop.evaluate(() => document.activeElement.textContent), 'Ver en la web');
      assert.equal(await desktop.locator('.desk-message .desk-check').count(), 1);
      assert.equal(await desktop.locator('.desk-discard').isVisible(), false, 'nothing is left to discard');
      await picture(desktop, 'steps-end');

      // Later than usual in every way: it says so, lets him go on, and ends well.
      await desktop.evaluate(() => Object.assign(/** @type {HTMLElement} */ (document.querySelector('.desk')).dataset, { usual: 0, seenWithin: 0 }));
      await desktop.fill('.desk-excerpt', 'Una entrevista corregida.');
      assert.equal(await desktop.locator('.desk-discard').textContent(), 'Descartar cambios');
      assert.equal(await desktop.locator('.desk-discard').isVisible(), true, 'now there is something');
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Publicando los cambios…');
      await says(desktop, 'Tarda un poco más de lo habitual');
      await title.focus();
      await says(desktop, 'la web aún enseña la versión anterior');
      assert.equal(await desktop.locator('.desk-publish').isEnabled(), true);
      await says(desktop, 'Cambios publicados. Ya se pueden ver en la web.');
      assert.equal(await desktop.locator('.desk-discard').isVisible(), false, 'nothing is left to discard');
      assert.equal(await title.evaluate(field => field === document.activeElement), true, 'he was writing');
      assert.match(await (await desktop.request.get(`${origin}/prensa/`)).text(), /Una entrevista corregida/);

      // He leaves his copy of the text while the web is still late: what he opens next is the post, with nothing on its way.
      await visit(desktop);
      await desktop.evaluate(() => Object.assign(/** @type {HTMLElement} */ (document.querySelector('.desk')).dataset, { seenWithin: 0 }));
      const post = desktop.locator('.desk-web li', { hasText: 'Paso a paso' }).getByText('Editar');
      await desktop.locator('.desk-web summary', { hasText: 'Prensa' }).click();
      Object.assign(github, { upload: 0, lag: 2000 });
      await post.click();
      await desktop.fill('.desk-excerpt', 'La última corrección.');
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'la web aún enseña la versión anterior');
      await saved(desktop);
      await confirm(desktop, '.desk-discard', 'Sí, borrar');
      await desktop.locator('.desk-home').waitFor();
      await post.click();
      await title.waitFor();
      assert.equal(await shown(), '', 'an old sending says nothing of this text');
      assert.match(await desktop.locator('.desk-publish').textContent(), /Publicar/);
      Object.assign(github, { delay: 50, upload: 0, lag: 0 });
      await demo.settled();
      await desktop.waitForTimeout(1500);

      assert.equal(await withdraw.textContent(), 'Sí, quitar de la web', 'it waits for the second press, however slow he is');
      await phone.keyboard.press('Escape');
      assert.equal(await withdraw.textContent(), 'Quitar de la web');
      await withdraw.click();
      await phone.locator('.desk-title').click();
      assert.equal(await withdraw.textContent(), 'Quitar de la web', 'a press on something else is a no');
    });

    await check('says how it ended in the list, in another tab and after closing the page', async () => {
      const hide = on => desktop.evaluate(hidden => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        document.dispatchEvent(new Event('visibilitychange'));
      }, on);
      const row = desktop.locator('.desk-open li', { hasText: 'Paso a paso' });
      const publish = async words => {
        await desktop.fill('.desk-excerpt', words);
        await desktop.locator('.desk-publish').click();
        await says(desktop, 'Publicando los cambios…');
      };
      Object.assign(github, { delay: 600, upload: 900 });
      await publish('Segunda corrección.');
      await desktop.locator('.desk-back').click();
      await row.getByText('Paso 3 de 4: subir a la web.').waitFor();
      await hide(true);
      await desktop.waitForFunction(() => document.title === 'Cambios publicados. Ya se ven en la web.');
      await desktop.locator('.desk-notice', { hasText: 'Paso a paso: Cambios publicados.' }).waitFor();
      await row.locator('.desk-check').waitFor();
      await hide(false);
      assert.equal(await desktop.title(), 'Escribir');

      await row.locator('h3 a').click();
      await publish('Tercera corrección.');
      await saved(desktop);
      const address = await desktop.evaluate(() => location.hash);
      await visit(desktop, address);
      await says(desktop, 'Paso 3 de 4');
      await says(desktop, 'Cambios publicados.');

      github.broken = true;
      await publish('Cuarta corrección.');
      await says(desktop, 'No se ha publicado por un error de la web. Tu texto está guardado.');
      assert.equal(await desktop.locator('.desk-steps').count(), 0);
      Object.assign(github, { broken: false, delay: 50, upload: 0 });
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Cambios publicados.');
    });

    await check('does not take the change of another text for this one', async () => {
      await newCard(desktop, 'Casi a la vez', 'Una entrevista.');
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Publicado.');
      // Times are in whole seconds: sent, another deploy, and saved, each in its own.
      Object.assign(github, { delay: 2500, lag: 1500 });
      await desktop.fill('.desk-excerpt', 'Una entrevista corregida.');
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Paso 2 de 4');
      await desktop.waitForTimeout(1100);
      await demo.rebuild();
      await demo.settled();
      await desktop.waitForTimeout(700);
      assert.doesNotMatch(await desktop.locator('.desk-message').textContent(), /Cambios publicados/);
      await says(desktop, 'Cambios publicados.');
      Object.assign(github, { delay: 50, lag: 0 });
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

    // Safari reports as errors the requests that a change of page cuts short.
    assert.deepEqual(errors.filter(error => !error.includes('due to access control checks')), []);
    console.log('Publication checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
