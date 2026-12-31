const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { webcrypto: { subtle } } = require('crypto');
const { deriveKey, lockPage } = require('./lock-page');

const DOOR = '<form data-sealed=SEALED_PAGE></form>';
const DESK = '<h1>Escribir</h1><div data-site-key=AUTHOR_ISSUES_TOKEN data-drafts-key=AUTHOR_DRAFTS_TOKEN></div>';
const SECRETS = { AUTHOR_PASSWORD: ' año de zaguán y forja\n', AUTHOR_ISSUES_TOKEN: 'llave-uno\n', AUTHOR_DRAFTS_TOKEN: 'llave-dos' };

let root;
const file = name => path.join(root, name, 'index.html');
const read = name => fs.readFileSync(file(name), 'utf8');
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-'));
  for (const [name, html] of [['clave', DOOR], ['escribir', DESK], ['articulos', '<h1>Artículos</h1>']]) {
    fs.mkdirSync(path.join(root, name));
    fs.writeFileSync(file(name), html);
  }
});
afterEach(() => fs.rmSync(root, { recursive: true }));

async function openWith(password) {
  const [, , iv, sealed] = /data-sealed=([^>]+)>/.exec(read('escribir'))[1].split('.').map(part => Buffer.from(part, 'base64url'));
  const key = await subtle.importKey('raw', deriveKey(password), 'AES-GCM', false, ['decrypt']);
  return Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed)).toString();
}

it('seals the page with its keys, and only the password opens it', async () => {
  expect(lockPage(root, SECRETS)).toEqual([]);
  expect(read('escribir')).not.toMatch(/llave|TOKEN|Escribir|zaguán/);
  expect(await openWith('año de zaguán y forja')).toBe('<h1>Escribir</h1><div data-site-key=llave-uno data-drafts-key=llave-dos></div>');
  expect(await openWith('año de zaguán y forja'.normalize('NFD'))).toContain('llave-uno');
  await expect(openWith('año de zaguán')).rejects.toThrow();
  expect(fs.existsSync(file('clave'))).toBe(false);
  expect(read('articulos')).toBe('<h1>Artículos</h1>');
});

it.each(Object.keys(SECRETS))('leaves the page out, and says so, without %s', name => {
  const env = { PATH: process.env.PATH, ...SECRETS, [name]: ' ' };
  const said = execFileSync(process.execPath, [path.join(__dirname, 'lock-page.js'), root], { env }).toString();
  expect(said).toContain(`::warning::`);
  expect(said).toContain(name);
  expect(fs.existsSync(file('escribir'))).toBe(false);
  expect(fs.existsSync(file('clave'))).toBe(false);
  expect(fs.existsSync(file('articulos'))).toBe(true);
});

it('stops when the page or the door has no place for what goes in', () => {
  fs.writeFileSync(file('clave'), '<form></form>');
  expect(() => lockPage(root, SECRETS)).toThrow('SEALED_PAGE');
  fs.writeFileSync(file('clave'), DOOR);
  fs.writeFileSync(file('escribir'), '<h1>Escribir</h1>');
  expect(() => lockPage(root, SECRETS)).toThrow('AUTHOR_DRAFTS_TOKEN');
});
