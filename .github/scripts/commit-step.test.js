// The commands of publish.yml that save a post, as GitHub runs them, in a repository of their own.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const workflow = fs.readFileSync(path.join(__dirname, '../workflows/publish.yml'), 'utf8');
const step = workflow.split(/^(?= {6}- )/m).find(part => part.includes('- name: Commit and push'));
const script = step.split('        run: |\n')[1].replace(/^ {10}/gm, '').replace(/\$\{\{.*?\}\}/g, '7');

let folder;
let work;
const env = () => ({ PATH: `${folder}/bin:${process.env.PATH}`, HOME: folder, GIT_CONFIG_NOSYSTEM: '1', VERB: 'draft', GITHUB_OUTPUT: path.join(folder, 'output') });
const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...args], { cwd: work, env: env(), encoding: 'utf8', stdio: 'pipe' });
function write(name, text = name) {
  fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true });
  fs.writeFileSync(path.join(work, name), text);
}
function start(files) {
  files.forEach(name => write(name));
  git('add', '.');
  git('commit', '-m', 'start');
  git('push', '-u', 'origin', 'main');
}
function save() {
  execFileSync('bash', ['-e', '-c', script], { cwd: work, env: env(), stdio: 'pipe' });
  return { output: fs.readFileSync(path.join(folder, 'output'), 'utf8'), pushed: git('ls-tree', '-r', '--name-only', 'origin/main').trim().split('\n'), left: git('status', '--porcelain') };
}

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-step-'));
  work = path.join(folder, 'site');
  fs.mkdirSync(path.join(folder, 'bin'));
  fs.writeFileSync(path.join(folder, 'bin/gh'), '#!/bin/sh\n', { mode: 0o755 });
  fs.mkdirSync(work);
  git('init', '-q', '-b', 'main');
  git('init', '-q', '--bare', '-b', 'main', '../remote.git');
  git('remote', 'add', 'origin', '../remote.git');
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

it('saves a post in a site that has no photos', () => {
  start(['content/uno.md']);
  write('content/dos.md');
  const { output, pushed } = save();
  expect(pushed).toEqual(['content/dos.md', 'content/uno.md']);
  expect(output).toContain('has_changes=true');
});

it('saves the first photo of a site, and nothing that is not content', () => {
  start(['content/uno.md']);
  write('static/images/uno.webp');
  write('otro.txt');
  const { pushed, left } = save();
  expect(pushed).toEqual(['content/uno.md', 'static/images/uno.webp']);
  expect(left).toBe('?? otro.txt\n');
});

it('saves that the last photo is gone', () => {
  start(['content/uno.md', 'static/images/uno.webp']);
  fs.rmSync(path.join(work, 'static'), { recursive: true });
  expect(save().pushed).toEqual(['content/uno.md']);
});

it('says when there is nothing to save', () => {
  start(['content/uno.md']);
  const { output } = save();
  expect(output).toMatch(/^has_changes=false\nrevision=[0-9a-f]{40}$/m);
});
