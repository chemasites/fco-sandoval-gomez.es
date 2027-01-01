// Run after zola build. No requests are sent to the production website.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { closeBrowser, openBrowser, overflows, readAsset, runChecks, sendAsset } = require('../.github/scripts/browser-tools.cjs');
const { deriveKey, sealPage } = require('../.github/scripts/lock-page');
const root = path.resolve(process.argv[2] || 'public');
// The pages run only the scripts of their own site, so here they must name this address.
const moved = html => html.replaceAll('https://fco-sandoval-gomez.es', `http://127.0.0.1:${server.address().port}`);
const server = http.createServer((request, response) => sendAsset(response, root, new URL(request.url, 'http://localhost').pathname, {}, moved));

// The author's page as it is deployed: sealed, and open only with the password. What is inside is checked in zola-folio.
async function checkLock(origin, context) {
  const html = name => moved(fs.readFileSync(path.join(root, name, 'index.html'), 'utf8'));
  const body = sealPage(html('admin'), html('clave'), deriveKey('año de zaguán y forja'));
  assert.doesNotMatch(body, /TOKEN/, 'The keys travel sealed');
  const page = await (await context({ viewport: { width: 390, height: 844 } })).newPage();
  await page.route(origin + '/admin/', route => route.fulfill({ contentType: 'text/html', body }));
  const password = page.locator('#door-password');
  const desk = page.locator('.desk');

  await page.goto(origin + '/admin/');
  await password.fill('otra');
  await password.press('Enter');
  await page.getByText('Contraseña incorrecta.').waitFor();
  assert.equal(await password.getAttribute('aria-invalid'), 'true');
  assert.equal(await overflows(page), false);
  assert.equal(await desk.count(), 0);
  // As a Mac may write it, and with the space that phones add.
  await password.fill('año de zaguán y forja '.normalize('NFD'));
  await password.press('Enter');
  await desk.waitFor();
  await page.reload();
  await desk.waitFor();
  assert.equal(await password.count(), 0, 'A browser that opened it once does not ask again');
  await page.goto(origin + '/escribir/');
  await page.waitForURL(origin + '/admin/');
  await desk.waitFor();

  // Texts that the first panel left in this browser. The page cannot reach GitHub here, so they must stay in it.
  const KINDS = { 'nuevo-articulo': 'articulo', 'nuevo-trabajo': 'trabajo', 'nueva-investigacion': 'investigacion', 'nueva-publicacion': 'publicacion' };
  await page.evaluate(kinds => kinds.forEach(kind => localStorage.setItem(`escribir:old-${kind}`, JSON.stringify({
    sha: 'abc', sent: '{}', text: { id: `old-${kind}`, kind, changed: '2027-01-01T10:00:00.000Z', fields: { title: `De antes, ${kind}`, ...(kind === 'nueva-investigacion' && { link_url: 'https://example.org/1' }) } },
  }))), Object.keys(KINDS));
  await page.evaluate(() => localStorage.setItem('escribir:broken', '{'));
  await page.reload();
  for (const kind of Object.keys(KINDS)) await page.locator('.desk-open', { hasText: `De antes, ${kind}` }).waitFor();
  const kept = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(key => /^(escribir|admin):/.test(key)).map(key => [key, localStorage.getItem(key)])));
  assert.deepEqual(Object.keys(kept).filter(key => key.startsWith('escribir:')), ['escribir:broken'], 'what cannot be read stays');
  for (const [old, kind] of Object.entries(KINDS)) {
    const { text, sha } = JSON.parse(kept[`admin:old-${old}`]);
    assert.equal(text.kind, kind);
    assert.equal(sha, 'abc', 'without its version it would look like a change of another device');
  }
  await page.goto(origin + '/admin/#old-nueva-investigacion');
  await page.reload();
  assert.equal(await page.locator('.desk-sheet [data-field="url"]:visible').inputValue(), 'https://example.org/1');
}

async function checkAnnex(origin, context) {
  const url = origin + '/anexo-tesis/';
  const status = page => page.locator('.annex-status').textContent();
  const turning = page => page.waitForFunction(() => document.querySelector('.annex-canvas').style.visibility === 'visible');
  const reads = (page, text) => page.waitForFunction(wanted => document.querySelector('.annex-status').textContent.includes(wanted), text);

  const wide = await (await context({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })).newPage();
  let images = 0;
  wide.on('request', request => { if (/archivos\/\d+\.webp/.test(request.url())) images++; });
  await wide.goto(url, { waitUntil: 'networkidle' });
  assert(images > 0 && images <= 8, `The annex loads only nearby pages, not ${images}`);
  assert(await wide.locator('.annex-side--left').isHidden(), 'The first page stands alone');
  await wide.locator('[data-action="next"]').click();
  await turning(wide);
  await reads(wide, '2-3');
  await wide.waitForFunction(() => document.querySelector('.annex-canvas').style.visibility === 'hidden');
  assert.equal(new URL(wide.url()).hash, '#ficha-001');
  assert.equal(await wide.locator('.annex-side:visible').count(), 2);
  const right = await wide.locator('.annex-side--right').boundingBox();
  await wide.mouse.move(right.x + right.width - 20, right.y + right.height - 80);
  await wide.mouse.down();
  await wide.mouse.move(right.x - right.width * 0.6, right.y + right.height - 120, { steps: 12 });
  await wide.mouse.up();
  await reads(wide, '4-5');
  await wide.keyboard.press('ArrowLeft');
  await reads(wide, '2-3');

  await wide.locator('[data-action="index"]').click();
  await wide.waitForFunction(() => document.querySelector('.annex-facades img').naturalWidth > 0);
  await wide.locator('#annex-query').fill('gongora');
  await wide.waitForFunction(() => document.querySelectorAll('.annex-results li').length === 1);
  await wide.locator('#annex-query').fill('yeso');
  await wide.waitForFunction(() => document.querySelectorAll('.annex-results li').length > 1);
  await wide.locator('#annex-query').fill('soledad 12');
  await wide.waitForFunction(() => document.querySelectorAll('.annex-results li').length === 1);
  await wide.keyboard.press('Enter');
  await wide.waitForFunction(() => !/\b(2-3)\b/.test(document.querySelector('.annex-status').textContent));
  assert.match(await status(wide), /^Ficha \d{3} /);
  assert.equal(await wide.locator('.annex-dialog').evaluate(el => el.open), false);
  await wide.locator('[data-action="zoom"]').click();
  await wide.waitForFunction(() => document.querySelector('.annex-side img[src*="/zoom/"]'));
  await wide.keyboard.press('Escape');
  assert.equal(await wide.locator('.annex-viewer.is-zoomed').count(), 0);
  assert.equal((await wide.request.head(origin + await wide.locator('.annex-download').getAttribute('href'))).status(), 200);

  // Phones are the main way in, so swipes run with and without motion.
  const handset = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };
  async function swipe(page, from, to) {
    const session = await page.context().newCDPSession(page);
    const touch = (type, x) => session.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 420 }] });
    await touch('touchStart', from);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', from + (to - from) * i / 8);
      await page.waitForTimeout(12);
    }
    await touch('touchEnd');
  }
  const tall = await (await context({ ...handset, reducedMotion: 'no-preference' })).newPage();
  await tall.goto(url + '#p-43', { waitUntil: 'networkidle' });
  assert.match(await status(tall), /^Ficha 021 .*\b43\b/);
  await Promise.all([turning(tall), swipe(tall, 320, 90)]);
  await reads(tall, 'Ficha 022');
  await swipe(tall, 320, 90);
  await reads(tall, '45');
  await swipe(tall, 90, 320);
  await reads(tall, '44');
  assert.equal(await overflows(tall), false);
  assert(await tall.locator('.annex-toolbar__download').isVisible(), 'The PDF is one tap away on a phone');
  await tall.setViewportSize({ width: 844, height: 390 });
  await reads(tall, '44-45');

  // Swipes made while a sheet lands, or while pages load, must all count.
  const quick = await (await context({ ...handset, reducedMotion: 'no-preference' })).newPage();
  await quick.goto(url, { waitUntil: 'networkidle' });
  for (let i = 0; i < 4; i++) await swipe(quick, 320, 90);
  await quick.waitForFunction(() => /\b5\b/.test(document.querySelector('.annex-status').textContent));

  const still = await (await context({ ...handset, reducedMotion: 'reduce' })).newPage();
  await still.goto(url, { waitUntil: 'networkidle' });
  await swipe(still, 320, 90);
  await reads(still, 'Ficha 001');

  const plain = await (await context({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })).newPage();
  await plain.goto(url, { waitUntil: 'networkidle' });
  assert(await plain.locator('.annex-pages img').count() > 200, 'Every page is there without JavaScript');
  assert(await plain.locator('.annex-pages img').first().isVisible());
  assert.equal(await plain.locator('#ficha-042').count(), 1);
  assert(await plain.locator('.annex-download').isVisible());
  assert.equal(await overflows(plain), false);
}

runChecks(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await openBrowser();
  const errors = [];
  async function context(options = {}) {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', ...options });
    // Absolute asset URLs are served from this build; third parties are blocked.
    await ctx.route('https://**/*', async route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'fco-sandoval-gomez.es') {
        const asset = readAsset(root, url.pathname);
        if (asset) return route.fulfill(asset);
      }
      return route.abort();
    });
    ctx.on('page', page => {
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.text().includes('Content Security Policy')) errors.push(message.text()); });
    });
    return ctx;
  }
  try {
    const desktop = await context({ viewport: { width: 1440, height: 1000 } });
    const page = await desktop.newPage();
    let indexes = 0;
    page.on('request', req => { if (req.url().includes('search_index')) indexes++; });
    await page.goto(origin, { waitUntil: 'networkidle' });
    assert.equal(indexes, 0, 'Search index must not download until search opens');
    assert.equal(await page.locator('.articles-section .article-card a').first().getAttribute('target'), null, 'Own-site permalinks open in the same tab');
    assert.equal(await page.locator('.index-row a').first().getAttribute('target'), '_blank', 'Research links open in a new tab');
    await page.locator('.search-toggle').click();
    await page.locator('#search-input').fill('caravaca');
    await page.waitForFunction(() => document.querySelectorAll('.search-result-item').length > 1);
    await page.keyboard.press('ArrowDown');
    const first = await page.locator('.search-result-item:focus').getAttribute('href');
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await page.locator('.search-result-item:focus').getAttribute('href'), first, 'Arrow navigation must continue after leaving the input');
    await page.keyboard.press('Escape');
    assert(await page.locator('.search-toggle').evaluate(el => el === document.activeElement));
    await page.locator('.search-toggle').click();
    await page.locator('#search-input').fill('acustica');
    await page.waitForFunction(() => document.querySelector('.search-result-title')?.textContent.toLowerCase().includes('acústica'));
    assert.equal(indexes, 1, 'Reopening search reuses its index');
    await page.keyboard.press('Escape');

    await page.goto(origin + '/articulos/arquitectura-pluribus/', { waitUntil: 'networkidle' });
    const imageButton = page.locator('.image-trigger').first();
    await imageButton.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#lightbox').evaluate(el => el.open));
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#lightbox-counter').textContent(), /^2 \/ /);
    await page.keyboard.press('Escape');
    assert(await imageButton.evaluate(el => el === document.activeElement));

    const mobile = await context({ viewport: { width: 390, height: 844 } });
    const phone = await mobile.newPage();
    await phone.goto(origin, { waitUntil: 'networkidle' });
    assert.equal(await phone.locator('.articles-section .posts-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1);
    assert.equal(await overflows(phone), false);
    assert(await phone.locator('.logo-photo').evaluate(el => el.naturalWidth === 88));
    assert(await phone.locator('.hero-background img').evaluate(el => el.currentSrc.includes('processed_images')));
    await phone.locator('.menu-toggle').click();
    await phone.keyboard.press('Escape');
    assert.equal(await phone.locator('.menu-toggle').getAttribute('aria-expanded'), 'false');
    await phone.locator('.site-footer .theme-toggle').click();
    assert(await phone.locator('html.theme-dark').count(), 'The theme button of the footer works');
    await phone.locator('.site-footer .theme-toggle').click();

    const noJS = await context({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const staticPage = await noJS.newPage();
    await staticPage.goto(origin + '/trabajos/', { waitUntil: 'networkidle' });
    assert.equal(await staticPage.locator('.img-skeleton img').first().evaluate(el => getComputedStyle(el).opacity), '1');

    const failure = await context();
    const errorPage = await failure.newPage();
    await errorPage.route('**/search_index*', route => route.abort());
    await errorPage.goto(origin, { waitUntil: 'networkidle' });
    await errorPage.locator('.search-toggle').click();
    await errorPage.waitForFunction(() => document.querySelector('#search-status').textContent.includes('No se pudo'));

    // Publications are grouped by year on one page, newest first, with a year index.
    await phone.goto(origin + '/publicaciones/', { waitUntil: 'networkidle' });
    assert.equal(await phone.locator('.pagination').count(), 0);
    const years = await phone.locator('.year-group h2').allTextContents();
    assert(years.length > 1);
    assert.deepEqual(years, [...years].sort().reverse(), 'Year headings run newest first');
    assert.deepEqual(await phone.locator('.year-nav a').allTextContents(), years);
    const oldest = years.at(-1);
    await phone.locator(`.year-nav a[href="#year-${oldest}"]`).click();
    await phone.waitForFunction(id => location.hash === '#' + id, `year-${oldest}`);
    const heading = phone.locator(`#year-${oldest}`);
    assert(await heading.evaluate(el => { const top = el.getBoundingClientRect().top; return top >= 0 && top < innerHeight; }), 'Year link scrolls to its heading');
    const source = heading.locator('xpath=..').locator('.publicacion-card').first();
    assert((await source.locator('.category').textContent()).trim().length > 0, 'Each entry shows its source');
    assert.equal(await source.locator('h3 a').getAttribute('target'), '_blank');
    assert.equal(await overflows(phone), false);
    await page.goto(origin + '/publicaciones/page/2/');
    await page.waitForURL(url => url.pathname === '/publicaciones/');

    // Posts are Spanish-only: EN/IT sections list them, old post URLs redirect,
    // and search uses the Spanish index. Static pages and the 404 stay localized.
    for (const [locale, note, missing, contact] of [
      ['en', 'These entries are published in Spanish.', 'Page not found', 'contact'],
      ['it', 'Questi contenuti sono pubblicati in spagnolo.', 'Pagina non trovata', 'contatto'],
    ]) {
      await page.goto(origin + '/' + locale + '/publicaciones/', { waitUntil: 'networkidle' });
      assert.equal(await page.locator('.pagination').count(), 0, 'Localized sections list every post on one page');
      assert(await page.locator('.publicacion-card').count() > 15);
      assert(await page.locator('.year-group h2').count() > 1);
      assert.equal(await page.locator('.year-nav').getAttribute('aria-label'), locale === 'en' ? 'Jump to year' : "Vai all'anno");
      assert.equal(await page.locator('.publicacion-card:not([lang="es"])').count(), 0);
      assert.equal((await page.locator('.language-note').textContent()).trim(), note);
      await page.goto(origin + '/' + locale + '/articulos/', { waitUntil: 'networkidle' });
      assert.equal(await page.locator('.article-featured').getAttribute('lang'), 'es');
      assert.match(new URL(await page.locator('.article-featured a').getAttribute('href')).pathname, /^\/articulos\/[^/]+\/$/);
      await page.goto(origin + '/' + locale + '/articulos/arquitectura-pluribus/');
      await page.waitForURL(url => url.pathname === '/articulos/arquitectura-pluribus/');
      assert.equal(await page.locator('html').getAttribute('lang'), 'es');
      assert.equal(new URL(await page.locator(`.site-footer .lang-nav a[hreflang="${locale}"]`).getAttribute('href')).pathname, '/' + locale + '/articulos/');
      await page.goto(origin + '/' + locale + '/', { waitUntil: 'networkidle' });
      await page.locator('.search-toggle').click();
      await page.locator('#search-input').fill('caravaca');
      await page.waitForFunction(() => document.querySelectorAll('.search-result-item').length > 1);
      await page.keyboard.press('Escape');
      await page.goto(origin + '/' + locale + '/contacto/', { waitUntil: 'networkidle' });
      await page.waitForURL('**/' + locale + '/sobre-mi/#' + contact);
      assert.equal(await page.locator('#' + contact).count(), 1);
      await page.goto(origin + '/' + locale + '/missing-page/', { waitUntil: 'networkidle' });
      await page.waitForURL('**/' + locale + '/404/');
      assert.equal(await page.locator('html').getAttribute('lang'), locale);
      assert.equal(await page.locator('.error-title').textContent(), missing);
      assert.equal(new URL(await page.locator('#error-home-link').getAttribute('href')).pathname, '/' + locale + '/');
      assert.equal(await page.locator('.search-toggle').getAttribute('aria-label'), locale === 'en' ? 'Toggle search' : 'Attiva ricerca');
    }

    // Thesis annex: a book, or a notice until its files are published.
    const published = fs.existsSync(path.join(root, 'anexo-tesis', 'archivos'));
    if (published) await checkAnnex(origin, context);
    else {
      await phone.goto(origin + '/anexo-tesis/', { waitUntil: 'networkidle' });
      assert(await phone.locator('.page-header h1').isVisible());
      assert(await phone.locator('.page-header .language-note').isVisible());
      assert.equal(await phone.locator('.annex-viewer, .annex-download').count(), 0);
    }

    await checkLock(origin, context);

    if (process.env.SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
      await phone.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'mobile.png'), fullPage: true });
      await page.goto(origin, { waitUntil: 'networkidle' });
      await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'desktop-dark.png'), fullPage: true });
    }
    assert.deepEqual(errors, [], 'No uncaught browser errors');
    console.log('Browser checks passed: search, dialogs, mobile, responsive images, no-JS images, loading failure, Spanish-only posts in EN/IT, retired post URLs, 404, the door of the author page and thesis annex (' + (published ? 'book' : 'notice only') + ').');
  } finally {
    await closeBrowser(browser);
  }
});
