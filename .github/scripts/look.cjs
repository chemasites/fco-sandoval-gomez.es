// Pictures of the site and its panel, on a computer and a phone, light and dark, in one sheet to look at after a change.
// Usage: node .github/scripts/look.cjs [folder]    without a folder, it makes one and says where
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, runChecks } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');
const SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 360, height: 740 } };
const LOOKS = Object.entries(SIZES).flatMap(([size, viewport]) => ['light', 'dark'].map(theme => ({ name: `${size}-${theme}`, size, viewport, theme })));

runChecks(async () => {
  const folder = path.resolve(process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'look-')));
  fs.mkdirSync(folder, { recursive: true });
  const demo = await startDemo({ delay: 50 });
  const { github, origin } = demo;
  const browser = await openBrowser();
  try {
    const devices = await Promise.all(LOOKS.map(async look => {
      const isPhone = look.size === 'phone';
      const context = await browser.newContext({ viewport: look.viewport, colorScheme: /** @type {'light' | 'dark'} */ (look.theme), isMobile: isPhone, hasTouch: isPhone, reducedMotion: 'reduce' });
      await context.route(url => url.origin !== origin, route => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      return { ...look, page };
    }));
    const [{ page: author }] = devices;

    const screens = [];
    // The same moment on every device, and then its pictures.
    async function screen(name, run) {
      await Promise.all(devices.map(async ({ name: look, page }) => {
        await run(page);
        await page.evaluate(() => Promise.all(Array.from(document.images).filter(image => image.loading !== 'lazy').map(image => image.decode().catch(() => {}))));
        await page.screenshot({ path: path.join(folder, `${name}-${look}.png`) });
      }));
      screens.push(name);
    }
    async function visit(page, hash = '') {
      await page.goto('about:blank');
      await page.goto(`${origin}/admin/${hash}`);
      await page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent !== 'Cargando…');
    }

    const kinds = Object.entries(loadFolio(demo.work).kinds);
    const has = (kind, type) => kind.fields.some(field => field.type === type);
    const [articleId, article] = kinds.find(([, kind]) => has(kind, 'content')) ?? [];
    const [cardId] = kinds.find(([, kind]) => !has(kind, 'content')) ?? [];
    const withList = kinds.find(([, kind]) => has(kind, 'choice'));

    await screen('web-home', page => page.goto(`${origin}/`));
    await screen('web-list', page => page.goto(`${origin}/${kinds[0][1].section}/`));
    await visit(author);
    const post = article && await author.locator(`.desk-web [data-kind="${articleId}"] li a:last-child`).first().getAttribute('href', { timeout: 1000 }).catch(() => null);
    if (post) await screen('web-post', page => page.goto(post));

    await screen('panel-home', page => visit(page));
    if (cardId) await screen('panel-card', page => visit(page, `#crear-${cardId}`));
    await screen('panel-missing', async page => {
      await visit(page, `#crear-${articleId ?? cardId}`);
      await page.locator('.desk-publish').click();
      await page.locator('.desk-message', { hasText: 'falta' }).waitFor();
    });
    if (withList) await screen('panel-choice', async page => {
      await visit(page, `#crear-${withList[0]}`);
      const { id } = withList[1].fields.find(({ type }) => type === 'choice');
      await page.locator(`.desk-sheet [data-field="${id}"]:visible .pick-button`).click();
    });
    if (post) {
      const hash = await author.locator(`.desk-web [data-kind="${articleId}"] li a[href^="#"]`).first().getAttribute('href');
      const body = author.locator('.desk-body .ProseMirror');
      await visit(author, hash);
      await body.locator('p').first().click({ position: { x: 1, y: 8 } });
      await author.keyboard.type('Corregido. ');
      await author.locator('.desk-tools input[type="file"]').setInputFiles(PHOTO);
      await author.locator('.desk-photo[data-state="ready"]').last().waitFor();
      await author.waitForFunction(() => document.querySelector('.desk-saved').textContent === 'Guardado');
      const open = async page => {
        await visit(page, hash);
        await page.locator('.desk-text').waitFor();
        await page.locator('.desk-cover .article-hero img').waitFor({ timeout: 2000 }).catch(() => {});
      };
      await screen('panel-write', open);
      await screen('panel-photo', async page => {
        await open(page);
        await page.locator('.desk-photo > img').first().click();
      });
      await screen('panel-preview', async page => {
        await open(page);
        await page.locator('.desk-preview').click();
      });
      await screen('panel-drafts', page => visit(page));

      // The web stays behind until `arrive`, so the last step can be seen.
      github.isHeld = true;
      await open(author);
      await author.locator('.desk-publish').click();
      await author.locator('.desk-message', { hasText: 'Suele tardar' }).waitFor();
      await demo.settled();
      await screen('panel-publishing', async page => {
        await open(page);
        await page.locator('.desk-message[data-tone="wait"]').waitFor();
      });
      demo.arrive();
      await screen('panel-published', page => page.locator('.desk-message[data-tone="done"]').waitFor());
    }

    const sheet = await (await browser.newContext({ viewport: { width: 1800, height: 900 } })).newPage();
    const picture = (name, look) => `<img src="data:image/png;base64,${fs.readFileSync(path.join(folder, `${name}-${look}.png`)).toString('base64')}" alt="">`;
    await sheet.setContent(`<style>body { margin: 24px; font: 20px system-ui; background: #888 } section { display: flex; gap: 16px; margin: 8px 0 40px } img { height: 420px }</style>
      ${screens.map(name => `<b>${name}</b><section>${LOOKS.map(({ name: look }) => picture(name, look)).join('')}</section>`).join('')}`);
    await sheet.evaluate(() => Promise.all(Array.from(document.images).map(image => image.decode())));
    await sheet.screenshot({ path: path.join(folder, 'sheet.png'), fullPage: true });
    console.log(`${screens.length} screens, ${screens.length * LOOKS.length} pictures. All together: ${path.join(folder, 'sheet.png')}`);
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
