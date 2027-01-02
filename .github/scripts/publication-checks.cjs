// What he sees from the press of "Publicar" until readers have it: each step, a web that is slow to change, and a deploy that
// fails.
const assert = require('node:assert/strict');
const { PHONE, runPanelChecks } = require('./panel-tools.cjs');

runPanelChecks(async ({ check, confirm, demo, device, github, newCard, origin, saved, says, visit }) => {
  const [desktop, phone] = await Promise.all([device(), device(PHONE)]);
  await check('shows each step when it happens, and says that it is on the web when it is', async () => {
    const step = words => desktop.waitForFunction(text => document.querySelector('.desk-step')?.textContent === text, words);
    const shown = () => desktop.locator('.desk-message').textContent();
    const title = desktop.locator('.desk-title');
    // Meanwhile, on the phone, one press of the two that it takes.
    const withdraw = phone.locator('.desk-withdraw');
    await visit(phone, '#articulos-2026-02-08-como-se-encola-una-silla');
    await withdraw.click();
    await newCard(desktop, 'Paso a paso', 'Una entrevista.');
    Object.assign(github, { wait: 300, delay: 900, upload: 900, isHeld: true });
    await desktop.locator('.desk-publish').click();
    await step('Paso 1 de 4: enviar.');
    github.wait = 0;
    await step('Paso 2 de 4: preparar la página.');
    await step('Paso 3 de 4: subir a la web.');
    assert.equal(await desktop.locator('.desk-steps [data-state="done"]').count(), 2);
    await demo.settled();
    await desktop.waitForTimeout(700);
    assert.doesNotMatch(await shown(), /Publicado/, 'the deploy has ended and readers still see the old web');
    demo.arrive();
    await says(desktop, 'Publicado. Ya se puede ver en la web.');
    assert.equal((await desktop.request.get(`${origin}/prensa/paso-a-paso/`)).status(), 200);
    assert.equal(await desktop.evaluate(() => document.activeElement.textContent), 'Ver en la web');
    assert.equal(await desktop.locator('.desk-message .desk-check').count(), 1);
    assert.equal(await desktop.locator('.desk-discard').isVisible(), false, 'nothing is left to discard');

    // Later than usual in every way: it says so, lets him go on, and ends well.
    github.isHeld = true;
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
    demo.arrive();
    await says(desktop, 'Cambios publicados. Ya se pueden ver en la web.');
    assert.equal(await desktop.locator('.desk-discard').isVisible(), false, 'nothing is left to discard');
    assert.equal(await title.evaluate(field => field === document.activeElement), true, 'he was writing');
    assert.match(await (await desktop.request.get(`${origin}/prensa/`)).text(), /Una entrevista corregida/);

    // He leaves his copy of the text while the web is still late: what he opens next is the post, with nothing on its way.
    await visit(desktop);
    await desktop.evaluate(() => Object.assign(/** @type {HTMLElement} */ (document.querySelector('.desk')).dataset, { seenWithin: 0 }));
    const post = desktop.locator('.desk-web li', { hasText: 'Paso a paso' }).getByText('Editar');
    await desktop.locator('.desk-web summary', { hasText: 'Prensa' }).click();
    Object.assign(github, { upload: 0, isHeld: true });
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
    demo.arrive();
    Object.assign(github, { delay: 50, upload: 0 });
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
    const row = desktop.locator('.desk-open li', { hasText: 'Hasta el final' });
    const publish = async words => {
      await desktop.fill('.desk-excerpt', words);
      await desktop.locator('.desk-publish').click();
      await says(desktop, 'Publicando los cambios…');
    };
    // The third step lasts until the check has seen it, however slow the machine is.
    const arrive = async () => {
      await demo.settled();
      demo.arrive();
    };
    await newCard(desktop, 'Hasta el final', 'Una entrevista.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Publicado.');
    Object.assign(github, { delay: 600, upload: 900, isHeld: true });
    await publish('Segunda corrección.');
    await desktop.locator('.desk-back').click();
    await row.getByText('Paso 3 de 4: subir a la web.').waitFor();
    await hide(true);
    await arrive();
    await desktop.waitForFunction(() => document.title === 'Cambios publicados. Ya se ven en la web.');
    await desktop.locator('.desk-notice', { hasText: 'Hasta el final: Cambios publicados.' }).waitFor();
    await row.locator('.desk-check').waitFor();
    await hide(false);
    assert.equal(await desktop.title(), 'Escribir');

    await row.locator('h3 a').click();
    github.isHeld = true;
    await publish('Tercera corrección.');
    await saved(desktop);
    const address = await desktop.evaluate(() => location.hash);
    await visit(desktop, address);
    await says(desktop, 'Paso 3 de 4');
    await arrive();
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
    Object.assign(github, { delay: 4000, isHeld: true });
    await desktop.fill('.desk-excerpt', 'Una entrevista corregida.');
    await desktop.locator('.desk-publish').click();
    await says(desktop, 'Paso 2 de 4');
    await desktop.waitForTimeout(1100);
    await demo.rebuild();
    await demo.settled();
    await desktop.waitForTimeout(700);
    assert.doesNotMatch(await desktop.locator('.desk-message').textContent(), /Cambios publicados/);
    demo.arrive();
    await says(desktop, 'Cambios publicados.');
    github.delay = 50;
  });
});
