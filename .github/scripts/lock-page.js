// Puts the two GitHub keys into the author's page of a built site and seals it, so only AUTHOR_PASSWORD opens it.
// Usage: node lock-page.js [public]
const fs = require('fs');
const path = require('path');
const { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } = require('crypto');
const { readConfig } = require('./site');

const SLOT = 'SEALED_PAGE';
const KEYS = ['AUTHOR_DRAFTS_TOKEN', 'AUTHOR_ISSUES_TOKEN'];
const ITERATIONS = 600000;
// Always the same for a site, so the key a browser remembers opens the page of the next deploy. Another for each site, so
// one list of guesses does not serve for all of them.
const SITE = /^base_url = "https?:\/\/(.+?)\/?"$/m.exec(readConfig(path.join(__dirname, '../..')))[1];
const SALT = Buffer.from(`folio:${SITE}`);

// Keyboards write an accent in one or in two characters. clave.js does the same.
const deriveKey = password => pbkdf2Sync(password.trim().normalize('NFC'), SALT, ITERATIONS, 32, 'sha256');

function fill(text, slot, value) {
  if (text.split(slot).length !== 2) throw new Error(`Expected one ${slot} in the page.`);
  return text.replace(slot, () => value);
}

function sealPage(html, door, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  // Browsers expect the tag at the end of the sealed text.
  const sealed = Buffer.concat([cipher.update(html, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return fill(door, SLOT, [ITERATIONS, ...[SALT, iv, sealed].map(part => part.toString('base64url'))].join('.'));
}

// What a password opens in a sealed page, or null. The browser does it in clave.js.
function openPage(html, password) {
  const [, , iv, sealed] = /data-sealed="?([^" >]+)/.exec(html)[1].split('.').map(part => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(password), iv).setAuthTag(sealed.subarray(-16));
  try {
    return decipher.update(sealed.subarray(0, -16), undefined, 'utf8') + decipher.final('utf8');
  } catch {
    return null;
  }
}

// Without the password or a key the page would be open or useless, so it is left out. The rest of the site goes on.
function lockPage(root, secrets) {
  const page = path.join(root, 'admin', 'index.html');
  const door = path.join(root, 'clave', 'index.html');
  // A site without photos has no repository for drafts, and its page no place for that key.
  const keys = KEYS.filter(name => name !== 'AUTHOR_DRAFTS_TOKEN' || fs.readFileSync(page, 'utf8').includes(name));
  const lacking = ['AUTHOR_PASSWORD', ...keys].filter(name => !secrets[name]?.trim());
  if (lacking.length) fs.rmSync(path.dirname(page), { recursive: true });
  else {
    const html = keys.reduce((text, name) => fill(text, name, secrets[name].trim()), fs.readFileSync(page, 'utf8'));
    fs.writeFileSync(page, sealPage(html, fs.readFileSync(door, 'utf8'), deriveKey(secrets.AUTHOR_PASSWORD)));
  }
  fs.rmSync(path.dirname(door), { recursive: true });
  return lacking;
}

if (require.main === module) {
  const lacking = lockPage(process.argv[2] || 'public', process.env);
  console.log(lacking.length ? `::warning::The author's page is left out of the site. Missing: ${lacking.join(', ')}` : 'The author\'s page is sealed.');
}

module.exports = { deriveKey, sealPage, openPage, lockPage };
