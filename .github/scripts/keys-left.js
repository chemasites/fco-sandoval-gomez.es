// Fails when a key of the panel is about to expire, or GitHub no longer takes it. keys.yml runs it every week, and GitHub sends
// an email when it fails. It never prints a key.
const { SOON, TOKENS } = require('./author-access');

const DAY = 24 * 60 * 60 * 1000;
const HOW = 'Renew it with the skill rotate-author-access.';

// Each one is tried on the repository it is for.
async function keysLeft(env, { ask = fetch, now = Date.now(), tokens = TOKENS } = {}) {
  const lines = await Promise.all(Object.values(tokens).filter(({ secret }) => env[secret]).map(async ({ secret: name, repository }) => {
    const answer = await ask(`https://api.github.com/repos/${repository}`, { headers: { Authorization: `Bearer ${env[name]}` } });
    if (answer.status === 401) return { isWrong: true, words: `${name}: GitHub does not accept it, so the author cannot publish or save. ${HOW}` };
    if (answer.status === 404) return { isWrong: true, words: `${name}: it cannot see ${repository}. ${HOW}` };
    if (answer.status !== 200) return { isWrong: true, words: `${name}: GitHub answered ${answer.status}, so nobody knows. Run this again.` };
    const expires = answer.headers.get('github-authentication-token-expiration');
    // As 2027-12-31 23:00:00 UTC.
    const left = expires ? Math.floor((Date.parse(expires) - now) / DAY) : NaN;
    if (Number.isNaN(left)) return { isWrong: true, words: `${name}: GitHub does not say when it expires. Look at https://github.com/settings/personal-access-tokens` };
    return left > SOON ? { isWrong: false, words: `${name}: ${left} days left` } : { isWrong: true, words: `${name}: expires in ${left} days. ${HOW}` };
  }));
  return lines.length ? lines : [{ isWrong: false, words: 'This site has no keys yet' }];
}

if (require.main === module) {
  keysLeft(process.env).then(lines => {
    for (const { isWrong, words } of lines) console.log(isWrong ? `::error::${words}` : words);
    process.exitCode = lines.some(({ isWrong }) => isWrong) ? 1 : 0;
  }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { keysLeft };
