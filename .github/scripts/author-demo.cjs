// The author's page on this computer, with a GitHub that lives in memory. Publishing uses the real scripts and a real build,
// on a copy of the project. The browser checks use it too.
// Usage: node .github/scripts/author-demo.cjs [port] [host] [--watch]
//   --watch   build again and reload the browser when a file of the site or the panel changes. The publisher needs a restart.
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, promisify } = require('node:util');
const { sendAsset } = require('./browser-tools.cjs');
const { failureStatus, publicationStatus, receivedStatus, storedStatus, uploadingStatus } = require('./publication-status');
const { configFile, readConfig } = require('./site');

const project = path.join(__dirname, '../..');
const KEYS = { site: 'demo-site-key', drafts: 'demo-drafts-key' };
// Milliseconds the page waits. The real site has longer ones.
const QUICK = { 'look-every': 400, 'save-after': 150, 'save-every': 0 };

// What the browser runs to know that there is a new build. A file, because the pages of the site admit no script inside them.
const RELOADER = "new EventSource('/demo/changes').onmessage = () => location.reload();";

async function startDemo({ port = 0, host = 'localhost', delay = 4000, fixture = false, shelf = false, watch = false } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'author-demo-'));
  process.once('exit', () => fs.rmSync(work, { recursive: true, force: true }));
  // An adopted site may build from more folders than these scripts know.
  const copied = fs.readdirSync(project).filter(name => !/^(\.|public$|node_modules$)/.test(name));
  for (const name of copied) {
    fs.cpSync(path.join(project, name), path.join(work, name), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  }
  // The checks bring their own kinds and posts, so they pass whatever a site has.
  if (fixture) fs.cpSync(path.join(__dirname, 'test'), work, { recursive: true });
  // A site whose texts have no photos, and so no repository for drafts.
  if (shelf) {
    const folio = JSON.parse(fs.readFileSync(path.join(work, 'folio.json'), 'utf8'));
    fs.writeFileSync(path.join(work, 'folio.json'), JSON.stringify({ ...folio, kinds: folio.kinds.filter(({ id }) => ['concierto', 'enlace'].includes(id)) }));
    const settings = configFile(work);
    fs.writeFileSync(settings, fs.readFileSync(settings, 'utf8').replace(/^drafts_repository = .*\n/m, ''));
  }
  process.env.FOLIO_ROOT = work;
  const { publishIssue, FormError } = require('./publish-issue');
  const config = readConfig(work);
  const site = /^repository = "(.+)"$/m.exec(config)[1];
  const drafts = /^drafts_repository = "([^#"]+)/m.exec(config)?.[1];

  const kept = new Map();
  const issues = [];
  // `delay` before the post is saved, `upload` before its deploy ends, `broken` for a deploy that fails. `isHeld`: the deploy ends
  // well and the web still shows the page of before, until `arrive`.
  const github = { kept, issues, online: true, wait: 0, delay, upload: 0, isHeld: false, broken: false };
  let held = '';
  let builds = 0;
  let current = '';
  let publishing = Promise.resolve();
  let origin = '';

  async function build() {
    builds += 1;
    const next = path.join(work, `public-${builds}`);
    await promisify(execFile)('zola', ['build', '--base-url', origin, '--output-dir', next, '--force'], { cwd: work });
    const page = path.join(next, 'admin/index.html');
    const html = Object.entries(QUICK).reduce((text, [name, wait]) => text.replace(new RegExp(`data-${name}="?\\d+"?`), `data-${name}="${wait}"`), fs.readFileSync(page, 'utf8'));
    fs.writeFileSync(page, html.replaceAll('https://api.github.com', `${origin}/github`).replace('AUTHOR_ISSUES_TOKEN', KEYS.site).replace('AUTHOR_DRAFTS_TOKEN', KEYS.drafts));
    return next;
  }

  // GitHub gives times in whole seconds.
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const say = (issue, body) => {
    const comment = { body, created_at: now(), updated_at: now(), user: { login: 'github-actions[bot]' } };
    issue.comments.push(comment);
    return comment;
  };
  const sleep = time => new Promise(done => setTimeout(done, time));
  function publish(issue, edited) {
    const received = say(issue, receivedStatus({ edited }));
    publishing = publishing.then(async () => {
      await sleep(github.delay);
      const runUrl = `${origin}/github/runs/${issue.number}`;
      try {
        const result = await publishIssue(issue, {
          isNew: !edited,
          root: path.join(work, 'content'),
          staticRoot: path.join(work, 'static'),
          fetch: async url => {
            const file = kept.get(new URL(url).pathname.split('/contents/')[1]);
            return { ok: Boolean(file), headers: new Headers(), arrayBuffer: async () => file.bytes };
          },
          log: () => {},
        });
        if (['draft', 'delete'].includes(result.verb)) {
          issue.state = 'closed';
          say(issue, storedStatus(result));
          if (result.verb === 'delete') current = await build();
          return;
        }
        Object.assign(received, { body: uploadingStatus({ edited }), updated_at: now() });
        const [next] = await Promise.all([build(), sleep(github.upload)]);
        const deployed = !github.broken;
        if (deployed && github.isHeld) held = next;
        else if (deployed) current = next;
        const status = publicationStatus({ deployed, withdrawn: !result.contentPath, pageUrl: `${origin}/${result.contentPath}`, runUrl });
        issue.state = status.state;
        say(issue, status.body);
      } catch (error) {
        if (!(error instanceof FormError)) console.error(error);
        say(issue, failureStatus({ formError: error instanceof FormError && error.message, runUrl }));
      }
    });
  }

  function answerApi(request, url, body) {
    const [, owner, name, rest] = /^\/github\/repos\/([^/]+)\/([^/]+)\/(.+)$/.exec(url.pathname) ?? [];
    const repository = `${owner}/${name}`;
    const key = request.headers.authorization?.replace('Bearer ', '');
    if (key !== (repository === drafts ? KEYS.drafts : KEYS.site)) return [401];
    const raw = request.headers.accept?.includes('raw');

    if (rest?.startsWith('contents/')) {
      const file = decodeURIComponent(rest.slice('contents/'.length));
      if (repository === site) {
        const wanted = path.resolve(work, file);
        if (!wanted.startsWith(path.join(work, 'content') + path.sep) || !fs.existsSync(wanted)) return [404];
        return [200, fs.statSync(wanted).isDirectory() ? fs.readdirSync(wanted).map(name => ({ name })) : fs.readFileSync(wanted)];
      }
      const known = kept.get(file);
      if (request.method === 'GET') {
        const inside = [...kept].filter(([other]) => other.startsWith(`${file}/`));
        if (known) return raw ? [200, known.bytes] : [200, { sha: known.sha, content: known.bytes.toString('base64') }];
        return inside.length ? [200, inside.map(([other, { sha }]) => ({ name: path.basename(other), sha }))] : [404];
      }
      // GitHub writes a file that is gone again, whatever version the request names.
      if (known && !body.sha) return [422];
      if (known && known.sha !== body.sha) return [409];
      if (request.method === 'DELETE') {
        if (!known) return [404];
        kept.delete(file);
        return [200, {}];
      }
      const bytes = Buffer.from(body.content, 'base64');
      const sha = crypto.randomUUID();
      kept.set(file, { bytes, sha });
      return [known ? 200 : 201, { content: { sha } }];
    }

    const number = Number(/^issues\/(\d+)/.exec(rest)?.[1]);
    const issue = issues.find(one => one.number === number);
    if (rest === 'issues' && request.method === 'POST') {
      const created = { number: 101 + issues.length, state: 'open', created_at: now(), updated_at: now(), title: body.title, body: body.body, comments: [] };
      issues.push(created);
      publish(created, false);
      return [201, created];
    }
    if (!issue) return [404];
    if (request.method === 'PATCH') {
      const changed = body.body !== issue.body;
      Object.assign(issue, body, { updated_at: now() });
      if (changed) publish(issue, true);
      return [200, issue];
    }
    return [200, issue.comments.filter(comment => comment.updated_at >= (url.searchParams.get('since') ?? ''))];
  }

  // Brings a change of the project to the copy, where his posts are, and tells the open pages.
  const viewers = new Set();
  function follow() {
    const changed = new Set();
    let soon;
    const bring = () => {
      const names = [...changed];
      changed.clear();
      publishing = publishing.then(async () => {
        for (const name of names) {
          try {
            fs.cpSync(path.join(project, name), path.join(work, name), { recursive: true });
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            fs.rmSync(path.join(work, name), { recursive: true, force: true });
          }
        }
        current = await build();
        console.log(`Built again: ${names.join(', ')}`);
        for (const viewer of viewers) viewer.write('data: new\n\n');
      }).catch(error => console.error(`Still the build of before.\n${error.stderr || error.message}`));
    };
    return copied.map(name => {
      const isFolder = fs.statSync(path.join(project, name)).isDirectory();
      return fs.watch(path.join(project, name), { recursive: isFolder }, (_, file) => {
        changed.add(isFolder && file ? path.join(name, file) : name);
        clearTimeout(soon);
        soon = setTimeout(bring, 100);
      });
    });
  }

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (watch && url.pathname === '/demo/changes') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      response.write(': open\n\n');
      viewers.add(response);
      return request.once('close', () => viewers.delete(response));
    }
    if (watch && url.pathname === '/demo/reload.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' });
      return response.end(RELOADER);
    }
    if (url.pathname.startsWith('/github/')) {
      if (!github.online) return request.socket.destroy();
      const chunks = [];
      try {
        for await (const chunk of request) chunks.push(chunk);
      } catch {
        // The page went away before it had sent everything.
        return undefined;
      }
      if (github.wait) await new Promise(done => setTimeout(done, github.wait));
      const [status, answer] = answerApi(request, url, chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null);
      response.writeHead(status, { 'content-type': 'application/json' });
      return response.end(Buffer.isBuffer(answer) ? answer : JSON.stringify(answer ?? {}));
    }
    // As GitHub Pages does, so the browser keeps old pages here too. The panel is asked for each time: the checks open it after
    // each change as if they had waited.
    const isKept = !watch && !url.pathname.startsWith('/admin/');
    const edit = watch ? html => `${html}<script src="/demo/reload.js"></script>` : undefined;
    return sendAsset(response, current, url.pathname, { 'cache-control': isKept ? 'max-age=600' : 'no-cache' }, edit);
  });
  await once(server.listen(port, host === 'localhost' ? 'localhost' : '0.0.0.0'), 'listening');
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  origin = `http://${host}:${address.port}`;
  current = await build();
  const watchers = watch ? follow() : [];
  return {
    origin,
    github,
    drafts,
    work,
    settled: () => publishing,
    // As when somebody else's change reaches the web.
    rebuild: async () => { current = await build(); },
    arrive() {
      github.isHeld = false;
      current = held || current;
    },
    async close() {
      for (const watcher of watchers) watcher.close();
      await publishing;
      server.closeAllConnections();
      await new Promise(done => server.close(done));
      fs.rmSync(work, { recursive: true, force: true });
    },
  };
}

if (require.main === module) {
  const { values, positionals: [port = '1112', host] } = parseArgs({ allowPositionals: true, options: { watch: { type: 'boolean' } } });
  startDemo({ port: Number(port), host, watch: values.watch }).then(({ github, origin, close }) => {
    github.upload = 4000;
    console.log(`${origin}/admin/`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => close().then(() => process.exit()));
  });
}

module.exports = { startDemo };
