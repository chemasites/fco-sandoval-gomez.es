// The author's page on this computer, with a GitHub that lives in memory. Publishing uses the real scripts and a real build,
// on a copy of the project. The browser checks use it too.
// Usage: node .github/scripts/author-demo.cjs [port] [host]
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { publishIssue, FormError } = require('./publish-issue');
const { failureStatus, publicationStatus, receivedStatus } = require('./publication-status');

const project = path.join(__dirname, '../..');
const KEYS = { site: 'demo-site-key', drafts: 'demo-drafts-key' };
// Milliseconds the page waits. The real site has longer ones.
const QUICK = { 'look-every': 400, 'save-after': 150, 'save-every': 0 };
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf' };

async function startDemo({ port = 0, host = 'localhost', delay = 4000 } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'author-demo-'));
  // Without the files of the thesis annex: 100 MB that every build would copy.
  const filter = from => path.relative(project, from) !== path.join('static', 'anexo-tesis');
  for (const name of ['content', 'templates', 'sass', 'static', 'config.toml', '.github/ISSUE_TEMPLATE']) {
    fs.cpSync(path.join(project, name), path.join(work, name), { recursive: true, mode: fs.constants.COPYFILE_FICLONE, filter });
  }
  const config = fs.readFileSync(path.join(work, 'config.toml'), 'utf8');
  const site = /^repository = "(.+)"$/m.exec(config)[1];
  const drafts = /^drafts_repository = "([^#"]+)/m.exec(config)[1];

  const kept = new Map();
  const issues = [];
  const github = { kept, issues, online: true, wait: 0, delay };
  let builds = 0;
  let current = '';
  let publishing = Promise.resolve();
  let origin = '';

  async function build() {
    builds += 1;
    const next = path.join(work, `public-${builds}`);
    await promisify(execFile)('zola', ['build', '--base-url', origin, '--output-dir', next, '--force'], { cwd: work });
    const page = path.join(next, 'escribir/index.html');
    const html = Object.entries(QUICK).reduce((text, [name, wait]) => text.replace(new RegExp(`data-${name}="?\\d+"?`), `data-${name}="${wait}"`), fs.readFileSync(page, 'utf8'));
    fs.writeFileSync(page, html.replace('https://api.github.com', `${origin}/github`).replace('AUTHOR_ISSUES_TOKEN', KEYS.site).replace('AUTHOR_DRAFTS_TOKEN', KEYS.drafts));
    current = next;
  }

  // GitHub gives times in whole seconds.
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const say = (issue, body) => issue.comments.push({ body, created_at: now(), user: { login: 'github-actions[bot]' } });
  function publish(issue, edited) {
    say(issue, receivedStatus({ edited }));
    publishing = publishing.then(async () => {
      await new Promise(done => setTimeout(done, github.delay));
      const runUrl = `${origin}/github/runs/${issue.number}`;
      try {
        const result = await publishIssue(issue, {
          root: path.join(work, 'content'),
          staticRoot: path.join(work, 'static'),
          fetch: async url => {
            const file = kept.get(new URL(url).pathname.split('/contents/')[1]);
            return { ok: Boolean(file), headers: new Headers(), arrayBuffer: async () => file.bytes };
          },
          log: () => {},
        });
        await build();
        const status = publicationStatus({ deployed: true, withdrawn: !result.contentPath, pageUrl: `${origin}/${result.contentPath}`, runUrl });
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
        return wanted.startsWith(path.join(work, 'content') + path.sep) && fs.existsSync(wanted) ? [200, fs.readFileSync(wanted)] : [404];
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
      const created = { number: 101 + issues.length, state: 'open', created_at: now(), updated_at: now(), title: body.title, body: body.body, labels: body.labels.map(label => ({ name: label })), comments: [] };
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
    return [200, issue.comments.filter(comment => comment.created_at >= (url.searchParams.get('since') ?? ''))];
  }

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/github/')) {
      if (!github.online) return request.socket.destroy();
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      if (github.wait) await new Promise(done => setTimeout(done, github.wait));
      const [status, answer] = answerApi(request, url, chunks.length ? JSON.parse(Buffer.concat(chunks)) : null);
      response.writeHead(status, { 'content-type': 'application/json' });
      return response.end(Buffer.isBuffer(answer) ? answer : JSON.stringify(answer ?? {}));
    }
    let file = path.join(current, path.normalize(decodeURIComponent(url.pathname)));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const found = fs.existsSync(file);
    response.writeHead(found ? 200 : 404, { 'content-type': TYPES[path.extname(file)] ?? 'text/html', 'cache-control': 'no-cache' });
    return response.end(fs.readFileSync(found ? file : path.join(current, '404.html')));
  });
  await new Promise(done => server.listen(port, host === 'localhost' ? 'localhost' : '0.0.0.0', done));
  origin = `http://${host}:${server.address().port}`;
  await build();
  return {
    origin,
    github,
    drafts,
    work,
    settled: () => publishing,
    async close() {
      await publishing;
      server.closeAllConnections();
      await new Promise(done => server.close(done));
      fs.rmSync(work, { recursive: true, force: true });
    },
  };
}

if (require.main === module) {
  const [port = '1112', host] = process.argv.slice(2);
  startDemo({ port: Number(port), host }).then(({ origin, close }) => {
    console.log(`${origin}/escribir/`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => close().then(() => process.exit()));
  });
}

module.exports = { startDemo };
