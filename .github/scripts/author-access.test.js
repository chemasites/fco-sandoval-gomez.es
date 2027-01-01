// Names of its own: a site may have no repository for drafts.
jest.mock('./site', () => ({ readConfig: () => ['base_url = "https://elolmo.example"', 'repository = "casa/elolmo.example"', global.withoutDrafts ? '' : 'drafts_repository = "casa/elolmo.example-drafts#main"'].join('\n') }));
const { readConfig } = require('./site');
const { deriveKey, sealPage } = require('./lock-page');
const { changePassword, deploy, link, prepare, problems, randomPassword, status } = require('./author-access');

const config = readConfig('');
const [SITE, DRAFTS] = ['repository', 'drafts_repository'].map(name => new RegExp(`^${name} = "([^#"]+)`, 'm').exec(config)[1]);

const DOOR = '<form data-sealed=SEALED_PAGE></form>';
const page = password => sealPage('<div data-site-key=llave></div>', DOOR, deriveKey(password));

// GitHub's command line: a deploy that starts, takes a while and ends.
function fakeTools({ conclusion = 'success', web, secrets = ['AUTHOR_DRAFTS_TOKEN', 'AUTHOR_ISSUES_TOKEN'] }) {
  const calls = [];
  let looks = null;
  const said = [];
  return {
    calls,
    said,
    say: words => said.push(words),
    copied: [],
    copy(text) { this.copied.push(text); },
    wait: async () => {},
    read: async () => web(),
    gh(args, input) {
      if (args.slice(0, 2).join(' ') === 'secret list') return JSON.stringify(secrets.map(name => ({ name })));
      calls.push({ args, input });
      if (args[0] === 'workflow') looks = 0;
      if (args[0] !== 'run') return '';
      if (looks === null) return '[{"databaseId":1,"status":"completed","conclusion":"failure"}]';
      looks += 1;
      return JSON.stringify([looks < 2 ? { databaseId: 1, status: 'completed', conclusion: 'failure' } : { databaseId: 2, status: looks < 4 ? 'in_progress' : 'completed', conclusion, url: 'https://github.com/runs/2' }]);
    },
  };
}

describe('the password', () => {
  it('is six words that nobody chose', () => {
    const [one, other] = [randomPassword(), randomPassword()];
    expect(one).toMatch(/^[a-z]{4,8}(-[a-z]{4,8}){5}$/);
    expect(one).not.toBe(other);
  });

  it('is stored, published and tried on the web, and is never shown', async () => {
    const password = 'zaguán con olor a cal';
    const tools = fakeTools({ web: () => page(password) });
    await changePassword(password, tools);
    expect(tools.calls[0]).toEqual({ args: expect.arrayContaining(['secret', 'set', 'AUTHOR_PASSWORD']), input: password });
    expect(tools.calls.some(({ args }) => args.join(' ').includes('workflow run deploy.yml'))).toBe(true);
    expect(JSON.stringify([tools.calls.map(({ args }) => args), tools.said])).not.toContain(password);
  });

  it('is not lost when the deploy fails: the next one uses it', async () => {
    const tools = fakeTools({ conclusion: 'failure', web: () => '' });
    await expect(changePassword('zaguán con olor a cal', tools)).rejects.toThrow(/runs\/2[\s\S]*is stored, and in the clipboard/);
    expect(tools.copied).toEqual(['zaguán con olor a cal']);
  });

  it('is not called done when the page on the web does not open with it', async () => {
    await expect(changePassword('zaguán con olor a cal', fakeTools({ web: () => page('la contraseña de antes') }))).rejects.toThrow('does not open');
  });

  it('waits for the keys, and changes nothing until they are there', async () => {
    const tools = fakeTools({ web: () => '', secrets: ['AUTHOR_DRAFTS_TOKEN'] });
    await expect(changePassword('zaguán con olor a cal', tools)).rejects.toThrow('then `token issues`.');
    expect(tools.calls).toEqual([]);
  });

  it('says when there is no page on the web', async () => {
    await expect(changePassword('zaguán con olor a cal', fakeTools({ web: () => '<h1>404</h1>' }))).rejects.toThrow('There is no page');
  });
});

it('says which deploy failed', async () => {
  await expect(deploy(fakeTools({ conclusion: 'failure' }))).rejects.toThrow('https://github.com/runs/2');
});

describe('a token', () => {
  // `may`: the addresses where it can write. An empty write answers 422 there, and 403 anywhere else.
  const github = ({ sees = [], may = [], status = 200 }) => async (url, { method }) => ({
    status: method === 'GET' ? status : may.some(place => url.includes(place)) ? 422 : 403,
    headers: new Headers({ 'github-authentication-token-expiration': '2027-12-31 23:00:00 UTC' }),
    json: async () => sees.map(name => ({ full_name: name })),
  });
  const annex = DRAFTS;
  const site = SITE;

  it('is accepted when it can do its job and nothing else', async () => {
    expect(await problems('drafts', 'x', github({ sees: [annex], may: [`${annex}/contents`] }))).toEqual([]);
    expect(await problems('issues', 'x', github({ may: [`${site}/issues`] }))).toEqual([]);
  });

  it.each([
    ['drafts', { sees: [annex, 'propietario/otro'], may: [`${annex}/contents`] }, 'propietario/otro'],
    ['drafts', { sees: [annex] }, 'cannot write'],
    ['drafts', { sees: [annex], may: [`${annex}/contents`, `${site}/issues`] }, 'more than it should'],
    ['issues', { may: [`${site}/issues`, `${site}/contents`] }, 'more than it should'],
    ['issues', { sees: [annex], may: [`${site}/issues`] }, annex],
    ['issues', { status: 401 }, 'does not accept'],
  ])('for %s is refused with %j', async (kind, answers, words) => {
    expect((await problems(kind, 'x', github(answers))).join(' ')).toContain(words);
  });

  it('is asked for with a link that fills in what matters', () => {
    const drafts = new URL(link('drafts')).searchParams;
    expect([drafts.get('target_name'), drafts.get('contents'), drafts.get('issues'), drafts.get('expires_in')]).toEqual([DRAFTS.split('/')[0], 'write', null, '365']);
    const issues = new URL(link('issues')).searchParams;
    expect([issues.get('target_name'), issues.get('contents'), issues.get('issues')]).toEqual([SITE.split('/')[0], null, 'write']);
  });
});

describe('what a site needs before the keys', () => {
  function github({ repository, authors, secrets = [], branch = 'main' }) {
    const said = [];
    const made = [];
    const [, name] = DRAFTS.split('/');
    const known = visibility => ({ name, visibility, defaultBranchRef: { name: branch } });
    let there = repository && known(repository);
    const gh = args => {
      const what = args.slice(0, 2).join(' ');
      if (what === 'repo list') return JSON.stringify(there ? [there] : []);
      if (what === 'variable list') return JSON.stringify(authors ? [{ name: 'FOLIO_AUTHORS', value: authors }] : []);
      if (what === 'secret list') return JSON.stringify(secrets);
      if (what === 'api user') return 'ana\n';
      made.push(args);
      if (what === 'repo create') there = known('PRIVATE');
      return '';
    };
    return { gh, said, made, say: words => said.push(words) };
  }

  it('is made once, private and for the account in use', () => {
    const fresh = github({});
    prepare(fresh);
    expect(fresh.made).toEqual([
      expect.arrayContaining(['repo', 'create', DRAFTS, '--private']), ['variable', 'set', 'FOLIO_AUTHORS', '--repo', SITE, '--body', 'ana'],
    ]);
    const ready = github({ repository: 'PRIVATE', authors: 'eva,ana' });
    prepare(ready);
    expect(ready.made).toEqual([]);
  });

  it.each([
    [{ repository: 'PUBLIC' }, 'is not private'], [{ repository: 'PRIVATE', branch: 'master' }, 'main branch'], [{ repository: 'PRIVATE', authors: 'eva' }, 'without ana'],
  ])('stops with %j', (state, words) => {
    const web = github(state);
    expect(() => prepare(web)).toThrow(words);
    expect(web.made).toEqual([]);
  });

  it('says what is missing and what is about to expire', () => {
    const empty = github({});
    status(empty);
    expect(empty.said.filter(words => words.startsWith('MISSING'))).toHaveLength(5);
    const old = github({ repository: 'PRIVATE', authors: 'ana', secrets: [
      { name: 'AUTHOR_DRAFTS_TOKEN', updatedAt: '2030-01-01T00:00:00Z' }, { name: 'AUTHOR_ISSUES_TOKEN', updatedAt: '2030-12-01T00:00:00Z' }, { name: 'AUTHOR_PASSWORD', updatedAt: '2030-01-01T00:00:00Z' },
    ] });
    status(old, Date.parse('2030-12-12T00:00:00Z'));
    expect(old.said.join('\n')).not.toContain('MISSING');
    expect(old.said.join('\n')).toMatch(/DRAFTS_TOKEN: EXPIRES in about 20 days[\s\S]*ISSUES_TOKEN: lasts about 354 days/);
    expect(old.made).toEqual([]);
  });
});

it('asks a site without photos for one key and no repository', () => {
  global.withoutDrafts = true;
  let access;
  jest.isolateModules(() => { access = require('./author-access'); });
  delete global.withoutDrafts;
  const said = [];
  const made = [];
  const gh = args => {
    if (args[1] === 'list') return '[]';
    if (args[0] === 'api') return 'ana';
    made.push(args.slice(0, 3).join(' '));
    return '';
  };
  access.status({ gh, say: words => said.push(words) });
  expect(said.filter(words => words.startsWith('MISSING')).map(words => words.split(':')[0].split(' ').at(-1))).toEqual(['FOLIO_AUTHORS', 'AUTHOR_ISSUES_TOKEN', 'AUTHOR_PASSWORD']);
  access.prepare({ gh, say: () => {} });
  expect(made).toEqual(['variable set FOLIO_AUTHORS']);
});
