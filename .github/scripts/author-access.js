// Changes what opens the author's page, its password and its two GitHub tokens, publishes it again and checks it. None of
// them is ever printed. For a Mac with `gh`. When to use what: .agnostic-ai/skills/rotate-author-access.md
// Usage: node author-access.js status | prepare | password | links | token drafts | token issues | deploy
const { execFileSync } = require('child_process');
const { randomInt } = require('crypto');
const fs = require('fs');
const path = require('path');
const { openPage } = require('./lock-page');
const { readConfig } = require('./site');

const project = path.join(__dirname, '../..');
const config = readConfig(project);
const setting = name => new RegExp(`^${name} = "(.+)"$`, 'm').exec(config)?.[1];
const SITE = setting('repository');
// A site without photos has no repository for drafts, and one key less.
const [DRAFTS, BRANCH = 'main'] = setting('drafts_repository')?.split('#') ?? [];
const NAME = new URL(setting('base_url')).hostname;
const PAGE = `${setting('base_url')}/admin/`;
const SEALED = /data-sealed/;

// `may` and `mayNot` are empty writes. They change nothing: GitHub answers 422 to a token that can write there.
const TOKENS = {
  ...(DRAFTS && { drafts: {
    secret: 'AUTHOR_DRAFTS_TOKEN',
    name: `${NAME} drafts`,
    repository: DRAFTS,
    permission: 'contents',
    sees: [DRAFTS],
    may: ['PUT', `/repos/${DRAFTS}/contents/textos/nada.json`],
    mayNot: ['POST', `/repos/${SITE}/issues`],
  } }),
  issues: {
    secret: 'AUTHOR_ISSUES_TOKEN',
    name: `${NAME} issues`,
    repository: SITE,
    permission: 'issues',
    sees: [],
    may: ['POST', `/repos/${SITE}/issues`],
    mayNot: ['PUT', `/repos/${SITE}/contents/nada.txt`],
  },
};

// Six words a person can type on a phone, and nobody chose.
function randomPassword() {
  const words = fs.readFileSync(path.join(__dirname, 'words.txt'), 'utf8').trim().split('\n');
  return Array.from({ length: 6 }, () => words[randomInt(words.length)]).join('-');
}

async function deploy({ gh, wait, say }) {
  const newest = () => JSON.parse(gh(['run', 'list', '--repo', SITE, '--workflow', 'deploy.yml', '--event', 'workflow_dispatch', '--limit', '1', '--json', 'databaseId,status,conclusion,url']))[0];
  const before = newest()?.databaseId;
  gh(['workflow', 'run', 'deploy.yml', '--repo', SITE, '--ref', 'main']);
  say('Publishing the page again. It takes about a minute.');
  for (let left = 60; left; left -= 1) {
    await wait(10000);
    const run = newest();
    if (!run || run.databaseId === before || run.status !== 'completed') continue;
    if (run.conclusion !== 'success') throw new Error(`The deploy failed, so the page is still the one from before: ${run.url}`);
    return;
  }
  throw new Error('The deploy has not ended after ten minutes. Look at it in GitHub Actions.');
}

const storedIn = ({ gh }) => JSON.parse(gh(['secret', 'list', '--repo', SITE, '--json', 'name,updatedAt']));

async function changePassword(password, tools) {
  // Without its keys the page is not published, so no password would open it.
  const stored = storedIn(tools).map(({ name }) => name);
  const lacks = Object.entries(TOKENS).filter(([, { secret }]) => !stored.includes(secret)).map(([kind]) => `\`token ${kind}\``);
  if (lacks.length) throw new Error(`The password comes last, and nothing has changed. First run \`links\`, and then ${lacks.join(' and ')}.`);
  tools.gh(['secret', 'set', 'AUTHOR_PASSWORD', '--repo', SITE], password);
  // From here on the next deploy uses it, whoever starts it: it must not be lost if this one fails.
  tools.copy(password);
  await deploy(tools).catch(error => { throw new Error(`${error.message}\nThe new password is stored, and in the clipboard: paste it in the password manager now. Repair the deploy and run \`deploy\`.`); });
  const page = await tools.read(PAGE);
  if (!SEALED.test(page)) throw new Error(`There is no page at ${PAGE}. Look at the last deploy, and then run \`password\` again.`);
  if (!openPage(page, password)) throw new Error('The page on the web does not open with the new password. Run the deploy again.');
  tools.say('Done: the page on the web opens with the new password, and no longer with the old one.');
}

// GitHub answers with a list also when something is not there, so what is missing is not an error.
function look({ gh }) {
  const [owner, name] = DRAFTS?.split('/') ?? [];
  const repository = DRAFTS && JSON.parse(gh(['repo', 'list', owner, '--limit', '1000', '--json', 'name,visibility,defaultBranchRef'])).find(one => one.name === name);
  const authors = JSON.parse(gh(['variable', 'list', '--repo', SITE, '--json', 'name,value'])).find(one => one.name === 'FOLIO_AUTHORS')?.value;
  const secrets = storedIn({ gh });
  return { repository, authors, secrets };
}

function checkRepository({ visibility, defaultBranchRef }) {
  if (visibility !== 'PRIVATE') throw new Error(`${DRAFTS} is not private. Drafts and photos would be public: make it private or choose another one.`);
  const branch = defaultBranchRef?.name;
  if (branch !== BRANCH) throw new Error(`The main branch of ${DRAFTS} is ${branch || 'missing'}, and drafts_repository says ${BRANCH}.`);
}

// The private repository of the drafts and who may publish. It changes nothing that is there already.
function prepare(tools) {
  const { repository, authors } = look(tools);
  if (repository) checkRepository(repository);
  else if (DRAFTS) {
    tools.gh(['repo', 'create', DRAFTS, '--private', '--add-readme', '--description', `Drafts and photos of ${NAME}. Its panel writes here.`]);
    checkRepository(look(tools).repository ?? {});
  }
  if (DRAFTS) tools.say(`${DRAFTS}: ${repository ? 'was there' : 'made'}, private.`);
  const account = tools.gh(['api', 'user', '--jq', '.login']).trim();
  if (!authors) tools.gh(['variable', 'set', 'FOLIO_AUTHORS', '--repo', SITE, '--body', account]);
  else if (!authors.split(',').includes(account)) throw new Error(`FOLIO_AUTHORS is ${authors}, without ${account}. The keys must belong to an account of that list.`);
  tools.say(`FOLIO_AUTHORS: ${authors || account}. Every key must be of that account.`);
}

const DAY = 24 * 60 * 60 * 1000;
// Below this many days it is time to renew a token.
const SOON = 30;
// The link of `links` asks for a year, and GitHub only says when the secret was stored.
const daysLeft = (stored, now = Date.now()) => Math.round((Date.parse(stored.updatedAt) + 365 * DAY - now) / DAY);
// What the access of this site has and what it lacks, with the command that puts it.
function status(tools, now = Date.now()) {
  const { repository, authors, secrets } = look(tools);
  const line = (done, name, note) => tools.say(`${done ? 'ok     ' : 'MISSING'} ${name}: ${note}`);
  const open = repository && repository.visibility !== 'PRIVATE';
  if (DRAFTS) line(repository && !open, `repository ${DRAFTS}`, open ? 'IS NOT PRIVATE' : repository ? 'private' : 'run `prepare`');
  else tools.say('        Drafts stay in the repository of the site: its texts have no photos.');
  if (DRAFTS && DRAFTS !== `${SITE}-drafts`) tools.say(`        Other sites call it ${SITE}-drafts.`);
  line(authors, 'variable FOLIO_AUTHORS', authors || 'run `prepare`');
  for (const [kind, { secret }] of Object.entries(TOKENS)) {
    const stored = secrets.find(one => one.name === secret);
    const left = stored && daysLeft(stored, now);
    line(stored, `secret ${secret}`, !stored ? `run \`links\`, and then \`token ${kind}\`` : left > SOON ? `lasts about ${left} days more` : `EXPIRES in about ${left} days: run \`links\``);
  }
  const password = secrets.some(one => one.name === 'AUTHOR_PASSWORD');
  line(password, 'secret AUTHOR_PASSWORD', password ? 'stored' : 'run `password`, the last one');
}

const link = kind => {
  const { name, repository, permission } = TOKENS[kind];
  const today = new Date().toISOString().slice(0, 10);
  return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: `${name} ${today}`, target_name: repository.split('/')[0], expires_in: '365', [permission]: 'write' })}`;
};

// What is wrong with a token, if anything. It must do its job and nothing else.
async function problems(kind, token, ask = fetch) {
  const { repository, sees, may, mayNot } = TOKENS[kind];
  const answer = ([method, address]) => ask(`https://api.github.com${address}`, { method, headers: { Authorization: `Bearer ${token}` }, body: method === 'GET' ? undefined : '{}' });
  const listed = await answer(['GET', '/user/repos?visibility=private&per_page=100']);
  if (listed.status !== 200) return ['GitHub does not accept it.'];
  const seen = (await listed.json()).map(({ full_name: name }) => name);
  const wrong = [];
  if (String(seen) !== String(sees)) wrong.push(`It sees these private repositories: ${seen.join(', ') || 'none'}. It should see: ${sees.join(', ') || 'none'}.`);
  if ((await answer(may)).status !== 422) wrong.push(`It cannot write in ${repository}.`);
  if ((await answer(mayNot)).status === 422) wrong.push('It can do more than it should.');
  return wrong;
}

const copy = text => execFileSync('pbcopy', { input: text });
const tools = {
  copy,
  say: console.log,
  gh: (args, input) => execFileSync('gh', args, { input, stdio: ['pipe', 'pipe', 'inherit'] }).toString(),
  wait: time => new Promise(done => setTimeout(done, time)),
  read: async url => (await fetch(`${url}?v=${Date.now()}`)).text(),
};
const paste = () => execFileSync('pbpaste').toString().trim();

const commands = {
  status: () => status(tools),
  prepare: () => prepare(tools),
  // Always at random: anyone can download the sealed page and try the passwords that people choose.
  async password(own) {
    if (own) throw new Error('The password is always made at random. Run `password` alone.');
    const password = randomPassword();
    await changePassword(password, tools);
    console.log('It is in the clipboard. Paste it in the password manager before copying anything else: GitHub does not show it again.');
  },
  links() {
    for (const kind of Object.keys(TOKENS)) console.log(`${kind}, only for ${TOKENS[kind].repository}:\n${link(kind)}\n`);
  },
  async token(kind) {
    if (!TOKENS[kind]) throw new Error('Say which one: ' + Object.keys(TOKENS).map(name => `\`token ${name}\``).join(' or '));
    const token = paste();
    if (!/^github_pat_\w{60,}$/.test(token)) throw new Error('There is no GitHub token in the clipboard. Copy it and run this again.');
    const wrong = await problems(kind, token);
    if (wrong.length) throw new Error(`Not stored. ${wrong.join(' ')} Delete it in GitHub and make another one with \`links\`.`);
    tools.gh(['secret', 'set', TOKENS[kind].secret, '--repo', SITE], token);
    copy('');
    console.log(`Stored as ${TOKENS[kind].secret}, and the clipboard is empty. It works after the next deploy.`);
  },
  async deploy() {
    await deploy(tools);
    if (!SEALED.test(await tools.read(PAGE))) throw new Error('The page is not on the web: a secret is missing: run `status`.');
    console.log('Done: the page is on the web with what is stored now.');
  },
};

if (require.main === module) {
  const [name, option] = process.argv.slice(2);
  if (!Object.hasOwn(commands, name ?? '')) {
    console.error('Usage: node author-access.js status | prepare | password | links | token drafts | token issues | deploy');
    process.exit(64);
  }
  Promise.resolve().then(() => commands[name](option)).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { SOON, TOKENS, changePassword, daysLeft, deploy, link, prepare, problems, randomPassword, status };
