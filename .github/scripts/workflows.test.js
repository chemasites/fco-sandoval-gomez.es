const fs = require('fs');
const path = require('path');

const folder = path.join(__dirname, '../workflows');
const jobs = fs.readdirSync(folder).flatMap(name => fs.readFileSync(path.join(folder, name), 'utf8')
  .split(/^jobs:.*$/m).at(-1).split(/^(?= {2}[\w-]+:$)/m).filter(job => job.trim())
  .map(job => ({ name: `${name}, ${job.trim().split(':')[0]}`, job })));
const building = jobs.filter(({ job }) => /zola build|verify-site\.sh/.test(job));

// A site may write its own deploy.yml, for a host that builds by itself.
it('finds the jobs that build', () => {
  expect(building.map(({ name }) => name)).toEqual(expect.arrayContaining(['check.yml, check', 'publish.yml, create-content']));
});

// A post could ask Zola to read .git/config, where the checkout leaves its key.
it.each(building)('$name: no key lies in the folder while Zola builds', ({ job }) => {
  const checkouts = job.split(/^(?= {6}- )/m).filter(step => step.includes('actions/checkout@'));
  expect(checkouts.length).toBeGreaterThan(0);
  for (const step of checkouts) expect(step).toMatch(/^ {10}persist-credentials: false$/m);
});

// The author of an action can move its tag to another code, and these jobs hold the keys of the site.
it('an action of others is named by its commit', () => {
  const used = jobs.flatMap(({ job }) => [...job.matchAll(/uses: (\S+)/g)].map(([, action]) => action));
  expect(used.length).toBeGreaterThan(0);
  for (const action of used) expect(action).toMatch(/^(?:\.\/|actions\/|.+@[0-9a-f]{40}$)/);
});

it.each(building)('$name: the step that builds has no secret', ({ job }) => {
  const builds = job.split(/^(?= {6}- )/m).filter(step => /zola build|verify-site\.sh/.test(step));
  for (const step of builds) expect(step).not.toMatch(/secrets\.|github\.token/);
});
