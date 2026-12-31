const fs = require('fs');
const path = require('path');

const folder = path.join(__dirname, '../workflows');
const jobs = fs.readdirSync(folder).flatMap(name => fs.readFileSync(path.join(folder, name), 'utf8')
  .split(/^jobs:.*$/m).at(-1).split(/^(?= {2}[\w-]+:$)/m).filter(job => job.trim())
  .map(job => ({ name: `${name}, ${job.trim().split(':')[0]}`, job })));
const building = jobs.filter(({ job }) => /zola build|verify-site\.sh/.test(job));

it('finds the jobs that build', () => {
  expect(building.map(({ name }) => name)).toEqual(expect.arrayContaining(['check.yml, check', 'crear-contenido.yml, create-content', 'main.yml, build']));
});

// A post could ask Zola to read .git/config, where the checkout leaves its key.
it.each(building)('$name: no key lies in the folder while Zola builds', ({ job }) => {
  const checkouts = job.split(/^(?= {6}- )/m).filter(step => step.includes('actions/checkout@'));
  expect(checkouts.length).toBeGreaterThan(0);
  for (const step of checkouts) expect(step).toMatch(/^ {10}persist-credentials: false$/m);
});

it.each(building)('$name: the step that builds has no secret', ({ job }) => {
  const builds = job.split(/^(?= {6}- )/m).filter(step => /zola build|verify-site\.sh/.test(step));
  for (const step of builds) expect(step).not.toMatch(/secrets\.|github\.token/);
});

it('the thesis annex leaves no key in the folder', () => {
  const action = fs.readFileSync(path.join(folder, '../actions/thesis-annex/action.yml'), 'utf8');
  const checkouts = action.split(/^(?= {4}- )/m).filter(step => step.includes('actions/checkout@'));
  expect(checkouts.length).toBeGreaterThan(0);
  for (const step of checkouts) expect(step).toMatch(/^ {8}persist-credentials: false$/m);
});
