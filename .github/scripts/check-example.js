// Is something of the example of zola-folio left in this site? The deploy asks it, so a client never publishes our texts.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { readConfig } = require('./site');

function leftovers(root) {
  const lock = path.join(root, 'folio.lock.json');
  if (!fs.existsSync(lock)) return [];
  const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
  const same = Object.entries(JSON.parse(fs.readFileSync(lock, 'utf8')).example ?? {}).filter(([name, was]) => fs.existsSync(path.join(root, name)) && hash(path.join(root, name)) === was).map(([name]) => name);
  if (/ejemplo\.es/i.test(readConfig(root))) same.push('config.toml (ejemplo.es)');
  return same;
}

if (require.main === module) {
  const left = leftovers(path.join(__dirname, '../..'));
  if (left.length) console.error(`Still as in the example:\n${left.join('\n')}`);
  if (left.length && !process.argv.includes('--warn')) process.exit(1);
}

module.exports = { leftovers };
