// Changes the password of the author's page, its two GitHub tokens and the one that reads the thesis annex, publishes the
// site again and checks it. None of them is ever printed. For a Mac with `gh`. When to use what: .agnostic-ai/skills/rotate-author-access.md
// Usage: node author-access.js password [custom] | links | token drafts | token issues | token annex | deploy
const { execFileSync } = require('child_process');
const { randomInt } = require('crypto');
const fs = require('fs');
const path = require('path');
const { openPage } = require('./lock-page');

const project = path.join(__dirname, '../..');
const config = fs.readFileSync(path.join(project, 'config.toml'), 'utf8');
const setting = name => new RegExp(`^${name} = "(.+)"$`, 'm').exec(config)[1];
const SITE = setting('repository');
const [DRAFTS] = setting('drafts_repository').split('#');
const ANNEX = /repository: (.+)/.exec(fs.readFileSync(path.join(project, '.github/actions/thesis-annex/action.yml'), 'utf8'))[1];
const PAGE = `${setting('base_url')}/admin/`;

// Anyone can download the sealed page and try passwords on it.
const SHORTEST = 16;

// Writes are empty. They change nothing: GitHub answers 422 to a token that can write there, and 200 to one that can read.
const TOKENS = {
  drafts: {
    secret: 'AUTHOR_DRAFTS_TOKEN',
    name: 'Borradores de Paco',
    repository: DRAFTS,
    permission: 'contents',
    access: 'write',
    sees: [DRAFTS],
    may: ['PUT', `/repos/${DRAFTS}/contents/textos/nada.json`],
    mayNot: ['POST', `/repos/${SITE}/issues`],
  },
  issues: {
    secret: 'AUTHOR_ISSUES_TOKEN',
    name: 'Publicar en la web de Paco',
    repository: SITE,
    permission: 'issues',
    access: 'write',
    sees: [],
    may: ['POST', `/repos/${SITE}/issues`],
    mayNot: ['PUT', `/repos/${SITE}/contents/nada.txt`],
  },
  annex: {
    secret: 'THESIS_ANNEX_TOKEN',
    name: 'Anexo de la tesis de Paco',
    repository: ANNEX,
    permission: 'contents',
    access: 'read',
    sees: [ANNEX],
    may: ['GET', `/repos/${ANNEX}/contents/data/anexo-tesis.json`],
    mayNot: ['PUT', `/repos/${ANNEX}/contents/nada.txt`],
  },
};

function randomPassword() {
  const posts = fs.readdirSync(path.join(project, 'content'), { encoding: 'utf8', recursive: true }).filter(name => name.endsWith('.md') && !/\.(en|it)\.md$/.test(name));
  const text = posts.map(name => fs.readFileSync(path.join(project, 'content', name), 'utf8')).join(' ');
  const words = [...new Set(text.match(/(?<![\p{L}\p{N}/.@_-])[a-z]{4,8}(?![\p{L}\p{N}/@_-])/gu))];
  if (words.length < 500) throw new Error('There are too few words in the posts for a good password.');
  return Array.from({ length: 5 }, () => words[randomInt(words.length)]).join('-');
}

async function deploy({ gh, wait, say }) {
  const newest = () => JSON.parse(gh(['run', 'list', '--repo', SITE, '--workflow', 'main.yml', '--event', 'workflow_dispatch', '--limit', '1', '--json', 'databaseId,status,conclusion,url']))[0];
  const before = newest()?.databaseId;
  gh(['workflow', 'run', 'main.yml', '--repo', SITE, '--ref', 'main']);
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

async function changePassword(password, tools) {
  if (password.trim().length < SHORTEST) throw new Error(`Too short: it needs ${SHORTEST} characters or more. Nothing has changed.`);
  tools.gh(['secret', 'set', 'AUTHOR_PASSWORD', '--repo', SITE], password);
  await deploy(tools);
  if (!openPage(await tools.read(PAGE), password)) throw new Error('The page on the web does not open with the new password. Run the deploy again.');
  tools.say('Done: the page on the web opens with the new password, and no longer with the old one.');
}

const link = kind => {
  const { name, repository, permission, access } = TOKENS[kind];
  const today = new Date().toISOString().slice(0, 10);
  return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: `${name} ${today}`, target_name: repository.split('/')[0], expires_in: '365', [permission]: access })}`;
};

// What is wrong with a token, if anything. It must do its job and nothing else.
async function problems(kind, token, ask = fetch) {
  const { repository, access, sees, may, mayNot } = TOKENS[kind];
  const answer = ([method, address]) => ask(`https://api.github.com${address}`, { method, headers: { Authorization: `Bearer ${token}` }, body: method === 'GET' ? undefined : '{}' });
  const listed = await answer(['GET', '/user/repos?visibility=private&per_page=100']);
  if (listed.status !== 200) return ['GitHub does not accept it.'];
  const seen = (await listed.json()).map(({ full_name: name }) => name);
  const wrong = [];
  if (String(seen) !== String(sees)) wrong.push(`It sees these private repositories: ${seen.join(', ') || 'none'}. It should see: ${sees.join(', ') || 'none'}.`);
  if ((await answer(may)).status !== (access === 'read' ? 200 : 422)) wrong.push(`It cannot ${access} in ${repository}.`);
  if ((await answer(mayNot)).status === 422) wrong.push('It can do more than it should.');
  return wrong;
}

const tools = {
  say: console.log,
  gh: (args, input) => execFileSync('gh', args, { input, stdio: ['pipe', 'pipe', 'inherit'] }).toString(),
  wait: time => new Promise(done => setTimeout(done, time)),
  read: async url => (await fetch(`${url}?v=${Date.now()}`)).text(),
};
const copy = text => execFileSync('pbcopy', { input: text });
const paste = () => execFileSync('pbpaste').toString().trim();

// A window of the Mac: what is typed there reaches neither the terminal nor the history.
function askInWindow(words) {
  const dialog = `text returned of (display dialog "${words}" with title "Contraseña de /admin/" default answer "" with hidden answer buttons {"Cancelar", "Aceptar"} default button 2 cancel button 1)`;
  try {
    return execFileSync('osascript', ['-e', dialog], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    throw new Error('Cancelled. Nothing has changed.');
  }
}

function chosenPassword() {
  let words = `Escribe la nueva contraseña. Necesita ${SHORTEST} caracteres o más.`;
  for (;;) {
    const password = askInWindow(words);
    if (password.length < SHORTEST) words = `Es corta: necesita ${SHORTEST} caracteres o más. Escribe otra.`;
    else if (askInWindow('Escríbela otra vez.') === password) return password;
    else words = 'No coinciden. Escribe la nueva contraseña.';
  }
}

const commands = {
  async password(own) {
    if (own && own !== 'custom') throw new Error('Do not write the password here: use `password custom`, and a window will ask for it.');
    const password = own ? chosenPassword() : randomPassword();
    await changePassword(password, tools);
    if (own) return;
    copy(password);
    console.log('It is in the clipboard. Paste it in the password manager before copying anything else: GitHub does not show it again.');
  },
  links() {
    for (const kind of Object.keys(TOKENS)) console.log(`${kind}, only for ${TOKENS[kind].repository}:\n${link(kind)}\n`);
  },
  async token(kind) {
    if (!TOKENS[kind]) throw new Error('Say which one: `token drafts`, `token issues` or `token annex`.');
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
    if (!/data-sealed/.test(await tools.read(PAGE))) throw new Error('The page is not on the web: one of its three secrets is missing.');
    console.log('Done: the page is on the web with what is stored now.');
  },
};

if (require.main === module) {
  const [name, option] = process.argv.slice(2);
  if (!Object.hasOwn(commands, name ?? '')) {
    console.error('Usage: node author-access.js password [custom] | links | token drafts | token issues | token annex | deploy');
    process.exit(64);
  }
  Promise.resolve().then(() => commands[name](option)).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { changePassword, deploy, link, problems, randomPassword };
