// What the long checks of the panel share: a computer and a phone with the panel open, and what the author does in it.
// ONLY="concert" node .github/scripts/author-checks.cjs    runs just the cases with that in their name. The ones that go on
// with the text of an earlier case need it too: then run the whole file.
const assert = require('node:assert/strict');
const path = require('node:path');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, runChecks } = require('./browser-tools.cjs');

const { ONLY = '', SCREENSHOT_DIR: shots } = process.env;

const ready = page => page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent !== 'Cargando…');
const saved = page => page.waitForFunction(() => document.querySelector('.desk-saved').textContent === 'Guardado');
const says = (page, words) => page.waitForFunction(text => document.querySelector('.desk-message').textContent.includes(text), words);
const body = page => page.locator('.desk-body .ProseMirror');
const valueOf = field => field.value;
const picture = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

// The buttons that ask twice.
async function confirm(page, button, words) {
  await page.locator(button).click();
  assert.equal(await page.locator(button).textContent(), words);
  await page.waitForTimeout(750);
  await page.locator(button).click();
}

// `fixture`: with the kinds and posts of test/, and not the ones of the site.
const runPanelChecks = (checks, { fixture = true } = {}) => runChecks(async () => {
  const demo = await startDemo({ delay: 50, fixture });
  const { github, origin } = demo;
  const browser = await openBrowser();
  const errors = [];
  let cases = 0;

  async function device(/** @type {import('playwright').BrowserContextOptions} */ options = { viewport: { width: 1280, height: 900 } }) {
    const context = await browser.newContext(options);
    await context.route(url => url.origin !== origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  }
  async function visit(page, hash = '') {
    await page.goto('about:blank');
    await page.goto(`${origin}/admin/${hash}`);
    await ready(page);
  }
  async function newCard(page, title, summary) {
    await visit(page, '#crear-enlace');
    await page.fill('.desk-title', title);
    await page.fill('.desk-excerpt', summary);
    await page.fill('[data-field="source"]', 'El Noroeste');
    await page.fill('[data-field="url"]', 'https://example.com/entrevista');
  }
  const texts = () => [...github.kept].filter(([name]) => name.startsWith('textos/')).map(([, { bytes }]) => JSON.parse(bytes));
  async function check(name, run) {
    if (!name.includes(ONLY)) return;
    cases += 1;
    const from = Date.now();
    await run().catch(error => { throw new Error(`Failed: ${name}`, { cause: error }); });
    console.log(`  ${name} (${Date.now() - from} ms)`);
  }

  try {
    const desktop = await device();
    const phone = await device({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await checks({ body, browser, check, confirm, demo, desktop, device, github, newCard, origin, phone, picture, saved, says, texts, valueOf, visit });
    assert.ok(cases, `No case has "${ONLY}" in its name`);
    // Safari reports as errors the requests that a change of page cuts short.
    assert.deepEqual(errors.filter(error => !error.includes('due to access control checks')), []);
    console.log(`${cases} cases passed`);
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});

module.exports = { runPanelChecks };
