const fs = require('fs');
const os = require('os');
const path = require('path');
const { keyLeft, keyNames } = require('./keys-left');

const NOW = Date.parse('2027-01-01T12:00:00Z');
const tokens = { drafts: { secret: 'AUTHOR_DRAFTS_TOKEN', repository: 'casa/olmo-drafts' } };
const github = (expires, status = 200) => async () => ({ status, headers: new Headers(expires ? { 'github-authentication-token-expiration': expires } : {}) });
const look = (ask, name = 'AUTHOR_DRAFTS_TOKEN', key = 'secret-key') => keyLeft(name, key, { ask, now: NOW, tokens });

it('says how long a key lasts', async () => {
  expect(await look(github('2027-03-02 12:00:00 UTC'))).toEqual({ isWrong: false, words: 'AUTHOR_DRAFTS_TOKEN: 60 days left' });
  expect(await look(github('2027-03-02 12:00:00 UTC'), 'ANNEX_TOKEN', 'github_pat_1')).toEqual({ isWrong: false, words: 'ANNEX_TOKEN: 60 days left' });
});

it.each([
  ['that expires soon', github('2027-01-21 12:00:00 UTC'), 'expires in 20 days'],
  ['with its date in another zone', github('2027-01-21 04:00:00 -0800'), 'expires in 20 days'],
  ['that GitHub refuses', github('', 401), 'does not accept'],
  ['that no longer sees its repository', github('', 404), 'cannot see casa/olmo-drafts'],
  ['without a date', github(''), 'does not say when'],
  ['while GitHub is down', github('', 503), 'answered 503'],
])('fails for a key %s, and does not print it', async (_, ask, words) => {
  const line = await look(ask);
  expect(line.isWrong).toBe(true);
  expect(line.words).toContain(words);
  expect(line.words).not.toContain('secret-');
});

it('tries a key of the panel on its repository, and one of the site on its account', async () => {
  const asked = [];
  const ask = (url, { headers }) => {
    asked.push(`${headers.Authorization} ${new URL(url).pathname}`);
    return github('2027-12-31 12:00:00 UTC')();
  };
  await look(ask);
  await look(ask, 'ANNEX_TOKEN', 'github_pat_1');
  expect(asked).toEqual(['Bearer secret-key /repos/casa/olmo-drafts', 'Bearer github_pat_1 /user']);
});

it('says of a key of the site what GitHub answered', async () => {
  expect((await look(github('', 404), 'ANNEX_TOKEN', 'github_pat_1')).words).toContain('answered 404');
});

it('sends nothing for a key that is not there, and never the key of another service', async () => {
  const ask = jest.fn();
  expect((await look(ask, 'AUTHOR_DRAFTS_TOKEN', '')).isWrong).toBe(false);
  expect(await look(ask, 'CLOUD_TOKEN', 'secret-of-another')).toEqual({ isWrong: false, words: 'CLOUD_TOKEN: it is not a key of GitHub, so look at its date where it was made' });
  expect(ask).not.toHaveBeenCalled();
});

it('finds the keys that the workflows use, and never the password', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-'));
  fs.writeFileSync(path.join(folder, 'deploy.yml'), 'a: ${{ secrets.AUTHOR_PASSWORD }}\nb: ${{ secrets.ANNEX_TOKEN }}\nc: ${{ secrets.GITHUB_TOKEN }}');
  fs.writeFileSync(path.join(folder, 'annex.yaml'), 'a: ${{ secrets.ANNEX_TOKEN }}\nb: ${{secrets.other_token}}\nc: ${{ secrets[\'THIRD_TOKEN\'] }}');
  expect(keyNames(folder, tokens)).toEqual(['ANNEX_TOKEN', 'AUTHOR_DRAFTS_TOKEN', 'OTHER_TOKEN', 'THIRD_TOKEN']);
  fs.rmSync(folder, { recursive: true });
  expect(keyNames()).toContain('AUTHOR_ISSUES_TOKEN');
  expect(keyNames()).not.toContain('AUTHOR_PASSWORD');
});
