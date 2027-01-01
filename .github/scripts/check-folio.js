// Does every post fit what folio.json asks for? A change there could leave old posts that their author cannot correct.
const fs = require('fs');
const path = require('path');
const { loadFolio, needsDrafts } = require('./folio');
const { configFile, isAdopted, readConfig } = require('./site');

const PLACED = ['title', 'description', 'date', 'image', 'content'];

function check(root) {
  const wrong = [];
  if (configFile(root) && needsDrafts(loadFolio(root).kinds) && !/^drafts_repository = "/m.test(readConfig(root))) {
    wrong.push('A kind has photos or a text, so the site needs drafts_repository, a private repository: author-access.js prepare');
  }
  const templates = path.join(root, 'templates');
  const showing = isAdopted(root)
    ? fs.readdirSync(templates, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.html') && !/^(admin|clave|components\/(compact|gallery|images|media|youtube))\.html$/.test(name))
    : ['page.html', 'components/cards.html'];
  const shown = showing.map(name => path.join(templates, name)).filter(fs.existsSync).map(name => fs.readFileSync(name, 'utf8')).join('\n');
  for (const [kind, { section, fields }] of Object.entries(loadFolio(root).kinds)) {
    const folder = path.join(root, 'content', section);
    const place = isAdopted(root) ? 'a template' : 'templates/page.html or components/cards.html';
    for (const { id } of shown ? fields : []) {
      if (PLACED.includes(id) || new RegExp(`extra\\.${id}\\b`).test(shown)) continue;
      wrong.push(`${kind}: the client fills in ${id}, and no reader sees it: show extra.${id} in ${place}`);
    }
    if (!fs.existsSync(path.join(folder, '_index.md'))) {
      wrong.push(`${kind}: content/${section}/_index.md is missing`);
      continue;
    }
    if (!/^sort_by = "date"$/m.test(fs.readFileSync(path.join(folder, '_index.md'), 'utf8'))) wrong.push(`${kind}: content/${section}/_index.md needs sort_by = "date", or Zola leaves its posts out`);
    for (const name of fs.readdirSync(folder).filter(name => name.endsWith('.md') && !name.startsWith('_'))) {
      const say = words => wrong.push(`content/${section}/${name}: ${words}`);
      if (!/^\d{4}-\d\d-\d\d-[a-z0-9-]+\.md$/.test(name)) say('the name must be YYYY-MM-DD-words.md');
      const [, front = '', body = ''] = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(fs.readFileSync(path.join(folder, name), 'utf8')) ?? [];
      const isDraft = /^draft = true$/m.test(front);
      for (const { id, required, options } of fields) {
        const value = id === 'content' ? body.trim() : new RegExp(`^${id}[ \\t]*=[ \\t]*"?(.*?)"?[ \\t]*$`, 'm').exec(front)?.[1];
        if (required && !value && !isDraft) say(`lacks ${id}`);
        if (options && value && !options.includes(value)) say(`${id} is "${value}", which is not an option in folio.json`);
      }
    }
  }
  return wrong;
}

if (require.main === module) {
  const wrong = check(path.join(__dirname, '../..'));
  if (wrong.length) {
    console.error(wrong.join('\n'));
    process.exit(1);
  }
  console.log('Every post fits folio.json');
}

module.exports = { check };
