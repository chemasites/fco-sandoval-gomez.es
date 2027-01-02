// Fails when a key of the site is about to expire, or GitHub no longer takes it. keys.yml runs it every week, and GitHub sends
// an email when it fails. It never prints a key.
// Usage: KEY_NAME=AUTHOR_ISSUES_TOKEN KEY=... node keys-left.js    looks at one key
//        node keys-left.js --names    the names of all, as an output of a workflow
const fs = require('fs');
const path = require('path');
const { SOON, TOKENS } = require('./author-access');

const DAY = 24 * 60 * 60 * 1000;
const WORKFLOWS = path.join(__dirname, '../workflows');

// Those of the panel, and the ones that the workflows use. A site may have its own, as for a private annex, and here nobody has to
// write them down. GitHub does not tell a small letter from a capital one in these names.
function keyNames(folder = WORKFLOWS, tokens = TOKENS) {
  const texts = fs.readdirSync(folder).filter(name => /\.ya?ml$/.test(name)).map(name => fs.readFileSync(path.join(folder, name), 'utf8'));
  const names = texts.flatMap(text => Array.from(text.matchAll(/\bsecrets(?:\.|\[['"])(\w+_TOKEN)\b/gi), ([, name]) => name.toUpperCase()));
  return [...new Set([...Object.values(tokens).map(({ secret }) => secret), ...names])].filter(name => name !== 'GITHUB_TOKEN').sort();
}

async function keyLeft(name, key, { ask = fetch, now = Date.now(), tokens = TOKENS } = {}) {
  const wrong = words => ({ isWrong: true, words: `${name}: ${words}` });
  const fine = words => ({ isWrong: false, words: `${name}: ${words}` });
  if (!key) return fine('it is not a secret of this repository, so there is nothing to look at');
  // One of the panel is tried on the repository it is for. What one of the site's own can see is not known here.
  const repository = Object.values(tokens).find(({ secret }) => secret === name)?.repository;
  // The key of another service is not for GitHub to see.
  if (!repository && !/^(github_pat|gh[a-z])_/.test(key)) return fine('it is not a key of GitHub, so look at its date where it was made');
  const how = repository ? 'Renew it with the skill rotate-author-access.' : 'Make another one with the same permissions, and store it under the same name.';
  const answer = await ask(`https://api.github.com/${repository ? `repos/${repository}` : 'user'}`, { headers: { Authorization: `Bearer ${key}` } });
  if (answer.status === 401) return wrong(`GitHub does not accept it, so what uses it fails. ${how}`);
  if (answer.status === 404 && repository) return wrong(`it cannot see ${repository}. ${how}`);
  if (answer.status !== 200) return wrong(`GitHub answered ${answer.status}, so nobody knows. Run this again.`);
  const expires = answer.headers.get('github-authentication-token-expiration');
  // As 2027-12-31 23:00:00 UTC.
  const left = expires ? Math.floor((Date.parse(expires) - now) / DAY) : NaN;
  if (Number.isNaN(left)) return wrong('GitHub does not say when it expires. Look at https://github.com/settings/personal-access-tokens');
  return left > SOON ? fine(`${left} days left`) : wrong(`expires in ${left} days. ${how}`);
}

if (require.main === module) {
  if (process.argv[2] === '--names') console.log(`names=${JSON.stringify(keyNames())}`);
  else {
    keyLeft(process.env.KEY_NAME, process.env.KEY).then(({ isWrong, words }) => {
      console.log(isWrong ? `::error::${words}` : words);
      process.exitCode = isWrong ? 1 : 0;
    }, error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}

module.exports = { keyLeft, keyNames };
