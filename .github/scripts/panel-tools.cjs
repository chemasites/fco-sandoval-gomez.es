// What the checks of the panel share: computers and phones to open it, and what the author does in it.
// node .github/scripts/author-checks.cjs concert    runs just the cases with that in their name
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, runChecks } = require('./browser-tools.cjs');

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const wanted = process.argv.slice(2).join(' ').toLowerCase();

const ready = page => page.waitForFunction(() => document.querySelector('.desk-notice')?.textContent !== 'Cargando…');
const saved = page => page.waitForFunction(() => document.querySelector('.desk-saved').textContent === 'Guardado');
const says = (page, words) => page.waitForFunction(text => document.querySelector('.desk-message').textContent.includes(text), words);
const body = page => page.locator('.desk-body .ProseMirror');
const valueOf = field => field.value;

// The buttons that ask twice.
async function confirm(page, button, words) {
  await page.locator(button).click();
  assert.equal(await page.locator(button).textContent(), words);
  await page.waitForTimeout(750);
  await page.locator(button).click();
}

// `fixture`: with the kinds and posts of test/, and not the ones of the site. `shelf`: without a repository for drafts.
const runPanelChecks = (checks, { fixture = true, shelf = false } = {}) => runChecks(async () => {
  const demo = await startDemo({ delay: 50, fixture, shelf });
  const { github, origin } = demo;
  const browser = await openBrowser();
  const errors = [];
  const names = [];
  let cases = 0;

  async function device(/** @type {import('playwright').BrowserContextOptions} */ options = { viewport: { width: 1280, height: 900 } }) {
    const context = await browser.newContext(options);
    await context.route(url => url.origin !== origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(`${error.message} ${/\/js\/\S+?:\d+/.exec(error.stack)?.[0] ?? ''}`));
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
  // A timeout says little. This adds the errors of the page, what the panel says and a picture of each screen.
  async function failure(name, { stack }) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'failed-'));
    const pages = browser.contexts().flatMap(context => context.pages()).filter(page => page.url().startsWith(origin));
    const screens = await Promise.all(pages.map(async (page, index) => {
      const picture = path.join(folder, `${index}.png`);
      await page.screenshot({ path: picture });
      const words = (await page.locator('.desk-notice, .desk-message').allInnerTexts()).join(' ');
      return `${picture}  ${words.replace(/\s+/g, ' ')}`;
    })).catch(error => [error.message]);
    return Object.assign(new Error(name), { stack: [`Failed: ${name}`, ...errors.map(error => `Error of the page: ${error}`), ...screens, stripVTControlCharacters(stack)].join('\n') });
  }
  async function check(name, run) {
    names.push(name);
    if (!name.toLowerCase().includes(wanted)) return;
    cases += 1;
    const from = Date.now();
    await run().catch(async error => { throw await failure(name, error); });
    console.log(`  ${name} (${Date.now() - from} ms)`);
  }

  try {
    await checks({ body, browser, check, confirm, demo, device, github, newCard, origin, saved, says, texts, valueOf, visit });
    assert.ok(cases, `No case has "${wanted}" in its name:\n${names.join('\n')}`);
    // Safari reports as errors the requests that a change of page cuts short.
    assert.deepEqual(errors.filter(error => !error.includes('due to access control checks')), []);
    console.log(`${cases} cases passed`);
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});

module.exports = { PHONE, runPanelChecks };
