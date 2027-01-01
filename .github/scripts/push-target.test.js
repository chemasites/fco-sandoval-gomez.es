const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pushTargets } = require('./push-target');

const here = __dirname;
const other = path.join(__dirname, 'test');

describe('the folder a command pushes from', () => {
  it.each([
    'git push', 'git push origin main', 'rtk git push', 'git --no-pager push', 'git -c user.name="A B" push', 'npm test && git push', 'GIT_TRACE=1 git push',
    'timeout 60 git push', 'git add . \\\n && git push', '(git push)', 'if true; then git push; fi', 'bash -lc "git push"', '/usr/bin/git push', 'git -C "$folder" push',
    'echo $(git push)', 'out="$(git push 2>&1)"', 'echo "a `git push`"', "# don't forget\ngit push", 'until git push; do sleep 5; done', 'while ! git push; do sleep 5; done',
    'if false; then :; elif git push; then :; fi', 'echo x | xargs git push', 'nice git push', 'timeout -s KILL 60 git push', 'env -u FOO git push', 'sudo -u me git push',
    'bash -c -- "git push"', 'sh -c -x "git push"', 'eval "git push"', 'cat <<EOF | sh\ngit push\nEOF', 'git subtree push -P docs origin x', 'git lfs push origin main', "cat <<EOF > notes.txt\nit's late\nEOF\ngit push",
    'git commit -m "$(echo "(")" && git push', 'cat <<EOF && git push\ntext\nEOF', 'bash <<EOF\ngit push\nEOF', 'cat <<< "a" && git push', '(cd test && ls); git push',
  ])('sees the push of %j', line => expect(pushTargets(line, here)).toEqual([here]));

  it.each([`git -C ${other} push`, 'git -C test push', 'cd test && git push', 'pushd test; git push', `cd "${other}"; git push`, "sh -c 'cd test && git push'"])('follows %j to the other folder', line => {
    expect(pushTargets(line, here)).toEqual([other]);
  });

  it('comes back from a subshell', () => expect(pushTargets('(cd test && git push); git push', here)).toEqual([other, here]));

  it('names every folder once', () => expect(pushTargets('git push; git push --tags; git -C test push', here)).toEqual([here, other]));

  it.each(['rg "git push" README.md', 'git stash push', 'git commit -m "fix: git push"', 'echo git push', 'git log --grep push', 'git status', '# git push',
    'git commit -m "$(cat <<\'EOF\'\nfix: detect git push in quotes\nEOF\n)"', 'git commit -F - <<EOF\ndocs: when to\ngit push\nEOF', "echo '$(git push)'", ''])(
    'leaves %j alone', line => expect(pushTargets(line, here)).toEqual([]));
});

const root = path.join(__dirname, '../..');
const hook = path.join(root, '.agnostic-ai/scripts/pre-push-check.sh');
// An adopted site may leave the hook out.
(fs.existsSync(hook) ? describe : describe.skip)('the hook', () => {
  let folder;
  beforeEach(() => {
    folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hook-')));
    execFileSync('git', ['init', '-q', folder]);
    fs.mkdirSync(path.join(folder, '.github/scripts'), { recursive: true });
  });
  afterEach(() => fs.rmSync(folder, { recursive: true }));
  const verify = script => fs.writeFileSync(path.join(folder, '.github/scripts/verify-site.sh'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const run = command => spawnSync(hook, { cwd: root, input: JSON.stringify({ cwd: root, tool_input: { command } }), encoding: 'utf8' });

  it('blocks a push when the checks of that folder fail, and says why', () => {
    verify('echo "broken $1"; exit 1');
    const { status, stderr } = run(`git -C ${folder} push`);
    expect(status).toBe(2);
    expect(stderr).toContain('broken --site');
  });

  it('runs the long checks where the core is made', () => {
    fs.mkdirSync(path.join(folder, 'tools'));
    fs.writeFileSync(path.join(folder, 'tools/folio.mjs'), '');
    verify('echo "broken $1"; exit 1');
    expect(run(`git -C ${folder} push`).stderr).toContain('broken --browser');
  });

  it('lets a good push and any other command through', () => {
    verify('exit 0');
    expect(run(`git -C ${folder} push`).status).toBe(0);
    verify('exit 1');
    expect(run(`rg "git push" ${folder}`).status).toBe(0);
  });
});
