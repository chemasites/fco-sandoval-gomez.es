// Does every module use what the others really have? TypeScript reads the plain JavaScript of the site: see tsconfig.json.
const { spawnSync } = require('child_process');
const path = require('path');

// Without noImplicitAny, TypeScript admits any name on an object of a JavaScript file, misspelled ones too. With it, it also
// asks for the type of every parameter (errors 7000 to 7099), and this code does not write those.
const UNTYPED = /error TS70\d\d:/;
const { signal, status, stdout, stderr, error } = spawnSync(path.join(__dirname, 'node_modules/.bin/tsc'), ['-p', __dirname, '--noImplicitAny', '--pretty', 'false'], { encoding: 'utf8' });
const problems = (stdout ?? '').split('\n').filter(line => /error TS\d+:/.test(line));
const wrong = problems.filter(line => !UNTYPED.test(line));
if (error || signal || wrong.length || (status && !problems.length)) {
  console.error(error?.message ?? (wrong.join('\n') || `tsc did not finish (${signal ?? status})\n${stdout}${stderr}`));
  process.exit(1);
}
