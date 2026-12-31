// Which folders does a shell command push from? Reads the event of an agent's hook on stdin and prints one folder per line.
// Usage: push-target.js < event.json
const fs = require('fs');
const os = require('os');
const path = require('path');

const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', '{']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);
// What follows these is text and not a command.
const READERS = new Set(['echo', 'printf', 'grep', 'rg']);
const TAKES_VALUE = new Set(['-c', '--git-dir', '--work-tree', '--namespace', '--config-env']);

// The text of a heredoc is not a command, unless a shell reads it.
const HEREDOC = /^(.*)(?<!<)<<-?[ \t]*(['"]?)([\w.-]+)\2(.*)\n(?:[\s\S]*?\n)??[ \t]*\3[ \t]*$/gm;
const withoutTexts = line => line.replace(HEREDOC, (all, before, _, word, after) => (/\b(?:ba|z|da)?sh\b/.test(before + after) ? all : `${before} ${after}`));

// Where the $( that starts at `from` ends.
function closing(line, from) {
  let depth = 0;
  let quote = '';
  for (let at = from; at < line.length; at += 1) {
    const char = line[at];
    if (char === '\\' && quote !== "'") at += 1;
    else if (quote) quote = char === quote ? '' : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')' && (depth -= 1) === 0) return at;
  }
  return line.length;
}

// The commands of a line, each as its words without quotes. A subshell starts with ['('] and ends with [')'].
function split(line) {
  const commands = [[]];
  // The shell also runs what "$(...)" holds between double quotes.
  const inside = [];
  let word = null;
  let quote = '';
  const endWord = () => {
    if (word !== null) commands.at(-1).push(word);
    word = null;
  };
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    if (char === '\\' && quote !== "'") {
      at += 1;
      if (line[at] !== '\n') word = (word ?? '') + (line[at] ?? '');
    } else if (quote === '"' && (char === '`' || line.startsWith('$(', at))) {
      const start = at + (char === '`' ? 1 : 2);
      const next = char === '`' ? line.indexOf('`', start) : closing(line, at + 1);
      at = next < 0 ? line.length : next;
      inside.push(...split(line.slice(start, at)));
    } else if (quote) {
      if (char === quote) quote = '';
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= '';
    } else if (char === '#' && word === null) {
      while (at + 1 < line.length && line[at + 1] !== '\n') at += 1;
    } else if (/[;|&()`\n]/.test(char)) {
      endWord();
      if (/[()]/.test(char)) commands.push([char]);
      commands.push([]);
    } else if (/\s/.test(char)) endWord();
    else word = (word ?? '') + char;
  }
  endWord();
  return [...commands, ...inside];
}

function goTo(from, folder = '~') {
  const to = path.resolve(from, folder.replace(/^~(?=\/|$)/, os.homedir()));
  // A name that only the shell knows, such as $folder: the checks of this folder are better than none.
  return fs.existsSync(to) ? to : from;
}

// The folder that `git` works in when these words, the ones after it, are a push.
function pushFolder(words, folder) {
  let from = folder;
  let at = 0;
  for (; words[at]?.startsWith('-'); at += 1) {
    if (words[at] === '-C') from = goTo(from, words[at += 1]);
    else if (TAKES_VALUE.has(words[at])) at += 1;
  }
  if (['subtree', 'lfs'].includes(words[at])) at += 1;
  return words[at] === 'push' ? from : null;
}

function pushTargets(line, cwd) {
  const found = new Set();
  const outer = [];
  let folder = cwd;
  for (const command of split(withoutTexts(line))) {
    const words = command.slice(Math.max(0, command.findIndex(word => !KEYWORDS.has(word) && !/^\w+=/.test(word))));
    const [name, ...rest] = words;
    if (name === '(') outer.push(folder);
    if (name === ')') folder = outer.pop() ?? folder;
    if (name === 'cd' || name === 'pushd') folder = goTo(folder, rest.find(word => word !== '--'));
    if (name === 'eval') pushTargets(rest.join(' '), folder).forEach(one => found.add(one));
    if (READERS.has(name)) continue;
    // Anywhere in the command: `timeout 60 git push` and `xargs git push` push too.
    words.forEach((word, at) => {
      const after = words.slice(at + 1);
      const program = path.basename(word);
      if (program === 'git') {
        const from = pushFolder(after, folder);
        if (from) found.add(from);
      }
      const option = SHELLS.has(program) ? after.findIndex(one => /^-[a-z]*c$/.test(one)) : -1;
      const script = option >= 0 && after.slice(option + 1).find(one => !one.startsWith('-'));
      if (script) pushTargets(script, folder).forEach(one => found.add(one));
    });
  }
  return [...found];
}

if (require.main === module) {
  const { cwd = process.cwd(), tool_input: { command = undefined } = {} } = JSON.parse(fs.readFileSync(0, 'utf8'));
  // An event of a shape this does not know is checked as a push: silence would let every push through.
  const folders = command === undefined ? [cwd] : pushTargets([command].flat().join(' '), cwd);
  for (const folder of folders) console.log(folder);
}

module.exports = { pushTargets };
