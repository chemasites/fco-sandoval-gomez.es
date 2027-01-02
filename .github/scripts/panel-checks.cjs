// The panel with the kinds of this site: each one opens on a phone, asks for all its fields and says what is missing.
const assert = require('node:assert/strict');
const { overflows } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');
const { runPanelChecks } = require('./panel-tools.cjs');

// The narrowest one in use.
const PHONE = { width: 320, height: 640 };

runPanelChecks(async ({ check, demo, device, visit }) => {
  const page = await device({ viewport: PHONE, isMobile: true, hasTouch: true });
  for (const [kind, { fields }] of Object.entries(loadFolio(demo.work).kinds)) {
    await check(`${kind}: every field fits the narrowest phone`, async () => {
      await visit(page, `#crear-${kind}`);
      await page.locator('.desk-sheet').waitFor();
      for (const { id } of fields) {
        const place = { image: '.desk-cover .desk-pick', content: '.desk-body .ProseMirror' }[id] ?? `.desk-sheet [data-field="${id}"]:visible`;
        assert.ok(await page.locator(place).count(), `the panel does not ask for ${id}`);
      }
      assert.equal(await overflows(page), false, 'wider than a phone');
      const small = await page.locator('.desk-sheet :is(input:not([type="file"]), textarea):visible').evaluateAll(all => all.filter(field => parseFloat(getComputedStyle(field).fontSize) < 16).map(field => field.dataset.field));
      assert.deepEqual(small, [], 'an iPhone zooms the page into these fields');
      for (const { id, type } of fields.filter(field => ['choice', 'date', 'time'].includes(field.type))) {
        const field = page.locator(`.desk-sheet [data-field="${id}"]`);
        await field.locator('.pick-button').tap();
        const panel = field.locator('.pick-panel');
        await panel.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
        const { x, y, width, height } = await panel.boundingBox();
        assert.ok(x >= 0 && x + width <= PHONE.width && y >= 0 && Math.round(y + height) === PHONE.height, `the ${type} of ${id} does not fit in a phone`);
        assert.equal(await panel.evaluate(node => node.scrollWidth > node.clientWidth), false, `the ${type} of ${id} is wider than its panel`);
        await page.touchscreen.tap(PHONE.width / 2, 20);
        assert.equal(await panel.isVisible(), false, `a tap outside does not close the ${type} of ${id}`);
      }
      await page.locator('.desk-publish').click();
      await page.locator('.desk-message', { hasText: 'Para publicar falta' }).waitFor();
    });
  }
}, { fixture: false });
