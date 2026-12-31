// What the browser checks and the demo share: the files of a built site, and a browser that always closes.
const fs = require('node:fs');
const path = require('node:path');

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf' };

function readAsset(root, pathname) {
  let file = path.join(root, decodeURIComponent(pathname));
  if (!file.startsWith(root + path.sep)) file = path.join(root, 'index.html');
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  return fs.existsSync(file) ? { body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' } : null;
}

function sendAsset(response, root, pathname, headers, edit = body => body) {
  const asset = readAsset(root, pathname);
  const { body, contentType } = asset ?? readAsset(root, '/404.html');
  response.writeHead(asset ? 200 : 404, { 'content-type': contentType, ...headers });
  response.end(contentType === 'text/html' ? edit(body.toString()) : body);
}

// Playwright is loaded here, so the demo runs without it.
const openBrowser = () => require('playwright').chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined });
// Google Chrome on a Mac sometimes closes without saying so.
const closeBrowser = browser => Promise.race([browser.close(), new Promise(done => setTimeout(done, 3000))]);
const overflows = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const runChecks = checks => checks().then(() => process.exit(), error => { console.error(error); process.exit(1); });

module.exports = { closeBrowser, openBrowser, overflows, readAsset, runChecks, sendAsset };
