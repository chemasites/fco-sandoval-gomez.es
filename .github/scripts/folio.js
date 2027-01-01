// folio.json says which kinds of text a site has and what each one asks for. The panel, the publisher and the checks read it.
const fs = require('fs');
const path = require('path');

const TYPES = ['text', 'date', 'choice', 'url', 'image', 'content', 'time', 'number'];
const TOP = ['title', 'description', 'date'];
const RESERVED = ['draft', 'source_issue', 'path', 'slug', 'aliases', 'template', 'extra', 'noindex', 'private', 'unpublished', 'undated'];
const NAME = /^[a-z][a-z0-9_]*$/;

function mistakes({ kinds = undefined, support = undefined } = {}) {
  if (!Array.isArray(kinds) || !kinds.length) return ['folio.json has no kinds of text'];
  const wrong = support ? [] : ['folio.json does not say whom to tell when something fails (`support`)'];
  const sections = new Set();
  const known = new Set();
  for (const { id: kind, section, name, create, hint, title_from: titleFrom, fields = [] } of kinds) {
    const say = words => wrong.push(`${kind}: ${words}`);
    if (known.has(kind)) say('there are two kinds with this name');
    known.add(kind);
    if (!NAME.test(kind ?? '')) say('the name of a kind takes only small letters, numbers and _');
    if (!/^[a-z0-9-]+$/.test(section ?? '')) say('needs a section, in small letters');
    if (sections.has(section)) say(`shares the section ${section}: each kind needs its own`);
    sections.add(section);
    if (![name, create, hint].every(Boolean)) say('needs `name`, `create` and `hint`');
    const ids = fields.map(({ id }) => id);
    for (const id of titleFrom ? ['date'] : TOP) if (!ids.includes(id)) say(`needs the field ${id}`);
    for (const id of ['title', 'description']) if (fields.some(field => field.id === id && !field.required)) say(`${id} must be required`);
    if (titleFrom) {
      const parts = [titleFrom].flat().map(id => fields.find(field => field.id === id));
      if (ids.includes('title')) say('has a title field and also title_from: keep one');
      if (!Array.isArray(titleFrom)) say('title_from must be a list, as in ["city"]');
      else if (!parts.length || !parts.every(field => ['text', 'choice'].includes(field?.type))) say('title_from must name text fields of this kind');
      else if (!parts[0].required) say(`title_from starts with ${parts[0].id}, so that field must be required`);
    }
    if (new Set(ids).size !== ids.length) say('repeats a field');
    for (const { id, label, type, options } of fields) {
      if (!NAME.test(id ?? '') || RESERVED.includes(id)) say(`the field ${id} cannot have that name`);
      if (!label) say(`the field ${id} needs a label`);
      if (!TYPES.includes(type)) say(`the field ${id} has an unknown type: ${type}`);
      if ((type === 'choice') !== Boolean(options?.length)) say(`the field ${id}: a choice needs options, and nothing else has them`);
      if ((id === 'date' && type !== 'date') || (id === 'content') !== (type === 'content') || (id === 'image') !== (type === 'image')) say(`the field ${id} cannot be of type ${type}`);
    }
    if (ids.includes('content') && ids.at(-1) !== 'content') say('content must be the last field');
  }
  return wrong;
}

function loadFolio(root = path.join(__dirname, '../..')) {
  const folio = JSON.parse(fs.readFileSync(path.join(root, 'folio.json'), 'utf8'));
  const wrong = mistakes(folio);
  if (wrong.length) throw new Error(wrong.join('\n'));
  // By name, in the order of the file.
  return { ...folio, kinds: Object.fromEntries(folio.kinds.map(({ id, ...kind }) => [id, kind])) };
}

// Photos wait in a private repository until their text is published. A site whose texts have none keeps its drafts itself.
const needsDrafts = kinds => Object.values(kinds).some(({ fields }) => fields.some(({ type }) => ['image', 'content'].includes(type)));

module.exports = { TOP, loadFolio, mistakes, needsDrafts };
