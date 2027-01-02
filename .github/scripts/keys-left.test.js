const { keysLeft } = require('./keys-left');

const NOW = Date.parse('2027-01-01T12:00:00Z');
const tokens = {
  issues: { secret: 'AUTHOR_ISSUES_TOKEN', repository: 'casa/olmo' },
  drafts: { secret: 'AUTHOR_DRAFTS_TOKEN', repository: 'casa/olmo-drafts' },
};
const env = { AUTHOR_ISSUES_TOKEN: 'secret-issues', AUTHOR_DRAFTS_TOKEN: 'secret-drafts' };
const github = (expires, status = 200) => async () => ({ status, headers: new Headers(expires ? { 'github-authentication-token-expiration': expires } : {}) });
const look = (ask, more = {}) => keysLeft({ ...env, ...more }, { ask, now: NOW, tokens });

it('says how long each key lasts', async () => {
  expect(await look(github('2027-03-02 12:00:00 UTC'))).toEqual([
    { isWrong: false, words: 'AUTHOR_ISSUES_TOKEN: 60 days left' },
    { isWrong: false, words: 'AUTHOR_DRAFTS_TOKEN: 60 days left' },
  ]);
});

it.each([
  ['that expires soon', github('2027-01-21 12:00:00 UTC'), 'expires in 20 days'],
  ['with its date in another zone', github('2027-01-21 04:00:00 -0800'), 'expires in 20 days'],
  ['that GitHub refuses', github('', 401), 'does not accept'],
  ['that no longer sees its repository', github('', 404), 'cannot see casa/olmo'],
  ['without a date', github(''), 'does not say when'],
  ['while GitHub is down', github('', 503), 'answered 503'],
])('fails for a key %s, and does not print it', async (_, ask, words) => {
  const lines = await look(ask);
  for (const line of lines) {
    expect(line.isWrong).toBe(true);
    expect(line.words).toContain(words);
    expect(line.words).not.toContain('secret-');
  }
});

it('tries each key on its own repository', async () => {
  const asked = [];
  await look((url, { headers }) => {
    asked.push(`${headers.Authorization} ${new URL(url).pathname}`);
    return github('2027-12-31 12:00:00 UTC')();
  });
  expect(asked).toEqual(['Bearer secret-issues /repos/casa/olmo', 'Bearer secret-drafts /repos/casa/olmo-drafts']);
});

it('leaves alone a site without a drafts repository, and one that is not on the web yet', async () => {
  const far = github('2027-12-31 12:00:00 UTC');
  expect(await look(far, { AUTHOR_DRAFTS_TOKEN: '' })).toHaveLength(1);
  expect(await look(far, { AUTHOR_DRAFTS_TOKEN: '', AUTHOR_ISSUES_TOKEN: '' })).toEqual([{ isWrong: false, words: 'This site has no keys yet' }]);
});
