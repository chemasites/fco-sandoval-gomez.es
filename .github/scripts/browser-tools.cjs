// What the browser checks and the demo share: the files of a built site, and a browser that always closes.
const fs = require('node:fs');
const path = require('node:path');

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf' };

function readAsset(root, pathname) {
  let file = path.join(root, decodeURIComponent(pathname));
  if (!file.startsWith(root + path.sep)) file = path.join(root, 'index.html');
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  return fs.existsSync(file) ? { body: fs.readFileSync(file), made: fs.statSync(file).mtime.toUTCString(), contentType: TYPES[path.extname(file)] || 'application/octet-stream' } : null;
}

function sendAsset(response, root, pathname, headers, edit = body => body) {
  const asset = readAsset(root, pathname);
  const { body, contentType } = asset ?? readAsset(root, '/404.html');
  response.writeHead(asset ? 200 : 404, { 'content-type': contentType, ...(asset && { 'last-modified': asset.made }), ...headers });
  response.end(contentType === 'text/html' ? edit(body.toString()) : body);
}

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// Playwright is loaded here, so the demo runs without it. The Chrome of a Mac serves, with nothing to install.
// BROWSER_ENGINE=webkit tries the one of Safari, after `npx playwright install webkit`.
function openBrowser() {
  const { BROWSER_ENGINE: engine = 'chromium', BROWSER_EXECUTABLE: own } = process.env;
  const chrome = engine === 'chromium' && fs.existsSync(CHROME) ? CHROME : undefined;
  return require('playwright')[engine].launch({ executablePath: own || chrome });
}
// Google Chrome on a Mac sometimes closes without saying so.
const closeBrowser = browser => Promise.race([browser.close(), new Promise(done => setTimeout(done, 3000))]);
const overflows = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
// Chooses in a list, a calendar or a clock of the panel as he does, by pressing. An empty value takes off what was chosen.
async function pick(field, value) {
  const kind = await field.evaluate(node => node.localName);
  await field.locator('.pick-button').click();
  if (!value) return field.locator('.pick-clear').click();
  if (kind === 'desk-choice') return field.getByRole('option', { name: value, exact: true }).click();
  if (kind === 'desk-time') {
    const [hour, minute] = value.split(':');
    await field.getByRole('group', { name: 'Hora' }).getByText(hour, { exact: true }).click();
    return field.getByRole('group', { name: 'Minutos' }).getByText(minute, { exact: true }).click();
  }
  const [year, month] = value.split('-').map(Number);
  const at = await field.locator('.pick-day[tabindex="0"]').getAttribute('data-day');
  const go = async (name, steps) => {
    for (let left = Math.abs(steps); left; left -= 1) await field.getByRole('button', { name: `${name} ${steps < 0 ? 'anterior' : 'siguiente'}` }).click();
  };
  await go('Año', year - Number(at.slice(0, 4)));
  await go('Mes', month - Number(at.slice(5, 7)));
  return field.locator(`[data-day="${value}"]`).click();
}

function runChecks(checks) {
  // A signal alone ends Node without its exit handlers, which remove the copy of the site and close the browser.
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
  return checks().then(() => process.exit(), error => { console.error(error); process.exit(1); });
}

module.exports = { closeBrowser, openBrowser, overflows, pick, readAsset, runChecks, sendAsset };
