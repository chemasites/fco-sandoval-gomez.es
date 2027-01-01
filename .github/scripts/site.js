// What kind of site this is. One made with `folio.mjs new` has the pages of zola-folio; an adopted one has its own, and only
// the panel and the publisher come from here.
const fs = require('fs');
const path = require('path');

const configFile = root => ['zola.toml', 'config.toml'].map(name => path.join(root, name)).find(file => fs.existsSync(file));
const readConfig = root => fs.readFileSync(configFile(root), 'utf8');

// Zola takes the date off the address of a post, unless the site says otherwise. The checks run without a site of their own.
const keepsDates = root => Boolean(configFile(root)) && /^paths_keep_dates[ \t]*=[ \t]*true\b/m.test(readConfig(root));

function isAdopted(root) {
  const lock = path.join(root, 'folio.lock.json');
  return fs.existsSync(lock) && JSON.parse(fs.readFileSync(lock, 'utf8')).adopted === true;
}

module.exports = { configFile, isAdopted, keepsDates, readConfig };
