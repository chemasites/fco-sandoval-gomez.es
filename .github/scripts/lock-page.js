// Puts the two GitHub keys into the author's page of a built site and seals it, so only AUTHOR_PASSWORD opens it.
// Usage: node lock-page.js [public]
const fs = require('fs');
const path = require('path');
const { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } = require('crypto');

const SLOT = 'SEALED_PAGE';
const KEYS = ['AUTHOR_DRAFTS_TOKEN', 'AUTHOR_ISSUES_TOKEN'];
const ITERATIONS = 600000;
// Fixed, so the key a browser remembers still opens the page of the next deploy.
const SALT = Buffer.from('fco-sandoval-gomez.es');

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
  const lacking = ['AUTHOR_PASSWORD', ...KEYS].filter(name => !secrets[name]?.trim());
  if (lacking.length) {
    fs.rmSync(path.dirname(page), { recursive: true });
    // The old address, which would lead to a page that is not there.
    fs.rmSync(path.join(root, 'escribir'), { recursive: true, force: true });
  }
  else {
    const html = KEYS.reduce((text, name) => fill(text, name, secrets[name].trim()), fs.readFileSync(page, 'utf8'));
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
