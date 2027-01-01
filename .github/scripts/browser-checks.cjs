// The built site in a browser: search, menu, gallery, the door of the author's page, and nothing blocked by the policy.
// Usage: node browser-checks.cjs [public]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { closeBrowser, openBrowser, overflows, runChecks, sendAsset } = require('./browser-tools.cjs');
const { deriveKey, sealPage } = require('./lock-page');
const { isAdopted, readConfig } = require('./site');

const project = path.join(__dirname, '../..');
const root = path.resolve(process.argv[2] || 'public');
const SITE = /^base_url = "(.+?)\/?"$/m.exec(readConfig(project))[1];
// The pages run only the scripts of their own site, so here they must name this address.
const moved = html => html.replaceAll(SITE, `http://127.0.0.1:${server.address().port}`);
const server = http.createServer((request, response) => sendAsset(response, root, new URL(request.url, 'http://localhost').pathname, {}, moved));
const pages = fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith('index.html') && !/^(admin|clave)\//.test(name)).map(name => `/${path.dirname(name)}/`.replace('/./', '/'));
const read = name => fs.readFileSync(path.join(root, name.slice(1), 'index.html'), 'utf8');
const isRedirect = name => /http-equiv="?refresh/.test(read(name));

runChecks(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await openBrowser();
  const errors = [];
  const open = async options => {
    const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
    await context.route(url => url.origin !== origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(`${page.url()} ${error.message}`));
    page.on('console', message => { if (/Content.Security.Policy/i.test(message.text())) errors.push(`${page.url()} ${message.text()}`); });
    return page;
  };
  const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
  try {
    // An adopted site has pages of its own, and this knows nothing of them.
    if (!isAdopted(project)) {
      const phone = await open(PHONE);
      // One page of each folder is enough: they share a template.
      const seen = new Set();
      for (const name of [...pages.filter(name => !isRedirect(name)), '/404.html']) {
        const group = name.split('/').slice(1, -2).join('/') || name;
        if (seen.has(group)) continue;
        seen.add(group);
        await phone.goto(origin + name);
        assert.equal(await overflows(phone), false, `${name} is wider than a phone`);
        assert.equal(await phone.locator('main h1').count(), 1, `${name} needs one title`);
        for (const image of await phone.locator('img:not([alt])').all()) assert.fail(`${name}: an image without alt, ${await image.getAttribute('src')}`);
      }
      await phone.goto(`${origin}/`);
      await phone.locator('.menu-toggle').click();
      assert.equal(await phone.locator('.menu-toggle').getAttribute('aria-expanded'), 'true');
      assert.equal(await phone.locator('.main-nav a').first().isVisible(), true);

      const desktop = await open({ viewport: { width: 1280, height: 900 } });
      await desktop.goto(`${origin}/`);
      const word = (await desktop.locator('.row :is(h2, h3)').first().textContent().catch(() => '')).split(' ').sort((a, b) => b.length - a.length)[0];
      if (word) {
        await desktop.locator('.search-toggle').click();
        await desktop.fill('#search-input', word);
        await desktop.locator('.search-result-item').first().waitFor();
        const [label, wanted] = await desktop.locator('.search-result-item').first().evaluate(result => {
          const named = [...document.querySelectorAll('.main-nav a')].find(link => link.pathname !== '/' && new URL(result.href).pathname.startsWith(link.pathname));
          return [result.querySelector('.search-result-type')?.textContent, named?.textContent.trim()];
        });
        assert.equal(label, wanted, 'a result says its section as the menu does');
      }
      const withGallery = pages.find(name => /gallery-grid/.test(read(name)));
      if (withGallery) {
        await desktop.goto(origin + withGallery);
        await desktop.locator('.gallery .image-trigger').first().click();
        const first = await desktop.locator('#lightbox-counter').textContent();
        await desktop.locator('.lightbox-next').click();
        assert.notEqual(await desktop.locator('#lightbox-counter').textContent(), first);
        await desktop.keyboard.press('Escape');
        assert.equal(await desktop.locator('#lightbox').evaluate(dialog => dialog.open), false);
      }
    }

    // The author's page as the deploy leaves it: sealed, and open only with the password.
    const door = await open(PHONE);
    const body = sealPage(moved(read('/admin')), moved(read('/clave')), deriveKey('una clave de prueba larga'));
    assert.doesNotMatch(body, /TOKEN/, 'The keys travel sealed');
    await door.route(`${origin}/admin/`, route => route.fulfill({ contentType: 'text/html', body }));
    await door.goto(`${origin}/admin/`);
    await door.fill('#door-password', 'otra');
    await door.keyboard.press('Enter');
    await door.getByText('Contraseña incorrecta.').waitFor();
    assert.equal(await overflows(door), false);
    await door.fill('#door-password', ' una clave de prueba larga ');
    await door.keyboard.press('Enter');
    await door.locator('.desk').waitFor();
    await door.reload();
    await door.locator('.desk').waitFor();
    assert.equal(await door.locator('#door-password').count(), 0, 'A browser that opened it once does not ask again');

    assert.deepEqual(errors, []);
    console.log('Browser checks passed');
  } finally {
    await closeBrowser(browser);
    server.close();
  }
});
