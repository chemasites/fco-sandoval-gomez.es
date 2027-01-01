// Is something of the example of zola-folio left in this site? The deploy asks it, so a client never publishes our texts.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { readConfig } = require('./site');

function leftovers(root) {
  const lock = path.join(root, 'folio.lock.json');
  if (!fs.existsSync(lock)) return [];
  const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
  const { example = {} } = JSON.parse(fs.readFileSync(lock, 'utf8'));
  const isSame = (name, was) => fs.existsSync(path.join(root, name)) && hash(path.join(root, name)) === was;
  const same = Object.entries(example).filter(([name, was]) => isSame(name, was)).map(([name]) => name);
  for (const words of ['ejemplo.es', 'ejemplo de zola-folio']) if (readConfig(root).toLowerCase().includes(words)) same.push(`config.toml (${words})`);
  // The rest of folio.json may serve as it is. These are the categories of a carpenter.
  const { kinds } = JSON.parse(fs.readFileSync(path.join(root, 'folio.json'), 'utf8'));
  const options = kinds.flatMap(({ fields }) => fields.map(field => field.options?.join(', ')));
  for (const words of ['Taller, Oficio, Noticias', 'Casa, Local, Restauración']) if (options.includes(words)) same.push(`folio.json (${words})`);
  return same;
}

if (require.main === module) {
  const left = leftovers(path.join(__dirname, '../..'));
  if (left.length) console.error(`Still as in the example:\n${left.join('\n')}`);
  if (left.length && !process.argv.includes('--warn')) process.exit(1);
}

module.exports = { leftovers };
