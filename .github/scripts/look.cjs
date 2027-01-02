// Pictures of the site and its panel, on a computer and a phone, light and dark, in one sheet. Run it before a change and after:
// it names the screens that changed since the last time, and the sheet has only those. It does not see a change of fewer than
// 20 pixels, or that a photo is now another one.
// Usage: node .github/scripts/look.cjs [folder]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, runChecks } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');

const PHOTO = path.join(__dirname, 'test/static/images/portada.jpg');
const SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 360, height: 740 } };
// A browser draws a photo a little different each time, so the pictures to compare have a flat colour in its place.
const FLAT = 'img { object-position: -9999px !important; background: #888 !important; transition: none !important }';
// About five pixels of the text vary too. This counts colour values, three in each pixel.
const NOISE = 60;
const LOOKS = Object.entries(SIZES).flatMap(([size, viewport]) => ['light', 'dark'].map(theme => ({ name: `${size}-${theme}`, size, viewport, theme })));

async function differ(...pictures) {
  const [before, now] = await Promise.all(pictures.map(picture => sharp(picture).raw().toBuffer()));
  return now.filter((value, at) => value !== before[at]).length > NOISE;
}

runChecks(async () => {
  const folder = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), `look-${path.basename(path.resolve(__dirname, '../..'))}`));
  const sheetFile = path.join(folder, 'sheet.png');
  const last = fs.existsSync(sheetFile) && fs.statSync(sheetFile).mtime.toLocaleString('sv');
  fs.mkdirSync(path.join(folder, 'flat'), { recursive: true });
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
    const changed = new Set();
    const flats = [];
    // The same moment on every device, and then its pictures.
    async function screen(name, run) {
      screens.push(name);
      await Promise.all(devices.map(async ({ name: look, page }) => {
        await run(page);
        await page.evaluate(() => Promise.all(Array.from(document.images).filter(image => image.loading !== 'lazy').map(image => image.decode().catch(() => {}))));
        await page.screenshot({ path: path.join(folder, `${name}-${look}.png`) });
        const flat = path.join(folder, 'flat', `${name}-${look}.png`);
        const now = await page.screenshot({ style: FLAT });
        if (!fs.existsSync(flat) || await differ(flat, now)) changed.add(name);
        flats.push([flat, now]);
      }));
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
      await screen('panel-published', async page => {
        await page.locator('.desk-message[data-tone="done"]').waitFor();
        await page.locator('.desk-saved', { hasText: 'Guardado' }).waitFor();
      });
    }

    const sheet = await (await browser.newContext({ viewport: { width: 1800, height: 900 } })).newPage();
    const picture = (name, look) => `<img src="data:image/png;base64,${fs.readFileSync(path.join(folder, `${name}-${look}.png`)).toString('base64')}" alt="">`;
    await sheet.setContent(`<style>body { margin: 24px; font: 20px system-ui; background: #888 } section { display: flex; gap: 16px; margin: 8px 0 40px } img { height: 420px }</style>
      ${(changed.size ? [...changed] : screens).map(name => `<b>${name}</b><section>${LOOKS.map(({ name: look }) => picture(name, look)).join('')}</section>`).join('')}`);
    await sheet.evaluate(() => Promise.all(Array.from(document.images).map(image => image.decode())));
    await sheet.screenshot({ path: sheetFile, fullPage: true });
    // At the end, so a run that fails half way does not count as the last time.
    for (const [file, picture] of flats) fs.writeFileSync(file, picture);
    console.log(`${last ? `Changed since ${last}: ${[...changed].join(', ') || 'nothing'}` : `${screens.length} screens`}\n${sheetFile}`);
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
