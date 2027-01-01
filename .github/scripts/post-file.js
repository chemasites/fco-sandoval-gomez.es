// The file of a post: what goes between its +++ marks, as TOML, and then its text. It reads only as much TOML as the posts use,
// and leaves as it was what it does not know.

// JSON string escapes are valid in TOML, so quotes, backslashes and control characters survive.
const tomlString = value => JSON.stringify(String(value));

const POST = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/;
const frontMatter = text => POST.exec(text)?.[1] ?? '';

const ENTRY = /^(\w+)[ \t]*=[ \t]*(?:\[(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'[^']*'|#[^\n]*|[^\]"'#])*\]|.*)$/gm;
// The tables that the panel knows nothing of (`links`, [taxonomies], [extra.seo]) go at the end, as they were.
const TABLE = /^(?=\[{1,2}[\w."-]+\]{1,2}[ \t]*(?:#.*)?$)/m;
const EXTRA = /^\[extra\].*\n?/;
function readParts(text) {
  const [, front, body] = POST.exec(text);
  const [top, ...tables] = `${front}\n`.split(TABLE);
  const extra = tables.find(table => EXTRA.test(table))?.replace(EXTRA, '') ?? '';
  const links = tables.filter(table => !EXTRA.test(table)).join('');
  const entries = part => [...part.matchAll(ENTRY)].map(([raw, key]) => [key, raw]);
  return { top: entries(top), extra: entries(extra), links, body };
}
const writeEntries = entries => entries.map(([, raw]) => `${raw}\n`).join('');
const writePost = (top, extra, links, body) => `+++\n${top}[extra]\n${extra}${links && `\n${links.trim()}\n`}+++\n${body}`;

// What a draft says of itself under [extra]: it was never on the web, or its author has not chosen a date.
const hasMark = (text, mark) => new RegExp(`^${mark} = true$`, 'm').test(frontMatter(text));
const withoutMark = (text, mark) => text.replace(new RegExp(`^${mark} = true\\n`, 'm'), '');

module.exports = { frontMatter, hasMark, readParts, tomlString, withoutMark, writeEntries, writePost };
