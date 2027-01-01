// The panel with the kinds of this site: each one opens on a phone, asks for all its fields and says what is missing.
const assert = require('node:assert/strict');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, overflows, runChecks } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');

// The narrowest one in use.
const PHONE = { width: 320, height: 640 };

runChecks(async () => {
  const demo = await startDemo({ delay: 50 });
  const browser = await openBrowser();
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: PHONE.width, height: PHONE.height }, isMobile: true, hasTouch: true });
    await context.route(url => url.origin !== demo.origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    for (const [kind, { name, fields }] of Object.entries(loadFolio().kinds)) {
      await page.goto('about:blank');
      await page.goto(`${demo.origin}/admin/#crear-${kind}`);
      await page.locator('.desk-sheet').waitFor();
      for (const { id } of fields) {
        const place = { image: '.desk-cover .desk-pick', content: '.desk-body .ProseMirror' }[id] ?? `.desk-sheet [data-field="${id}"]:visible`;
        assert.ok(await page.locator(place).count(), `${name}: the panel does not ask for ${id}`);
      }
      assert.equal(await overflows(page), false, `${name}: wider than a phone`);
      const small = await page.locator('.desk-sheet :is(input:not([type="file"]), textarea):visible').evaluateAll(all => all.filter(field => parseFloat(getComputedStyle(field).fontSize) < 16).map(field => field.dataset.field));
      assert.deepEqual(small, [], `${name}: an iPhone zooms the page into these fields`);
      for (const { id, type } of fields.filter(field => ['choice', 'date', 'time'].includes(field.type))) {
        const field = page.locator(`.desk-sheet [data-field="${id}"]`);
        await field.locator('.pick-button').tap();
        const panel = field.locator('.pick-panel');
        await panel.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
        const { x, y, width, height } = await panel.boundingBox();
        assert.ok(x >= 0 && x + width <= PHONE.width && y >= 0 && Math.round(y + height) === PHONE.height, `${name}: the ${type} of ${id} does not fit in a phone`);
        assert.equal(await panel.evaluate(node => node.scrollWidth > node.clientWidth), false, `${name}: the ${type} of ${id} is wider than its panel`);
        await page.touchscreen.tap(PHONE.width / 2, 20);
        assert.equal(await panel.isVisible(), false, `${name}: a tap outside does not close the ${type} of ${id}`);
      }
      await page.locator('.desk-publish').click();
      await page.locator('.desk-message', { hasText: 'Para publicar falta' }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log('Panel checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
