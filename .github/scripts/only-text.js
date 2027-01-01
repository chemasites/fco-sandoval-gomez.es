// The security of what is published. A post is text, never a program: the author's page gives the right to publish to whoever
// has its password, and that must not be the right to run something in the site or in the eyes of its readers.
// Before touching it: .agnostic-ai/rules/security.md. Its tests: 'refuses' in content-creator.test.js.
const { FormError } = require('./form-error');

// Zola runs what is between these marks when it builds the site, so only the three pieces of the posts may use them.
const MARK = /\{[{%#]/g;
const PIECE = /\{% <(?:media align="(?:left|right)"|gallery(?: id="[\w-]+")?)> %\}|\{% <\/(?:media|gallery)> %\}|\{\{ <youtube id="[\w-]+" \/> \}\}/y;
const TAGS = 'a|b|blockquote|br|code|div|em|figcaption|figure|h2|h3|h4|hr|i|img|li|ol|p|pre|s|small|span|strong|sub|sup|table|tbody|td|th|thead|tr|u|ul';
const HTML = new RegExp(`^<(?:/(?:${TAGS})\\s*|(?:${TAGS})(?:\\s+(?:align|alt|height|href|src|title|width)="[^"]*")*\\s*/?|!--.*--|https?://\\S*|[\\w.+-]+@[\\w.-]+)>$`, 'is');

// A letter or a colon written as a code, or after a backslash, hides an address that runs: java&#115;cript\:
const letterOf = code => String.fromCodePoint(Math.min(Number(code.replace(/^x/i, '0x')), 0x10ffff));
const plain = text => text
  .replace(/\\(?=[!-/:-@[-`{-~])/g, '')
  .replace(/&#(x[\da-f]+|\d+);?/gi, (_, code) => letterOf(code))
  .replace(/&(?:colon|tab|newline);/gi, name => (/colon/i.test(name) ? ':' : ''));
// `data:` only counts where an address goes: "Posdata: gracias" is a text.
const PROGRAM = /(?:java|vb)script:|(?<=(?:\]\(|\]:|=["'])<?|<)data:(?!image\/)/i;

// The text as it can be published, or a FormError with the first thing that cannot.
function onlyText(content) {
  let text = content.replace(/\\</g, '&lt;');
  const refuse = code => { throw new FormError(`El texto contiene código que no se puede publicar: ${code.split('\n')[0].slice(0, 40)}`); };
  const program = PROGRAM.exec(plain(text).replace(/[\u0000-\u0020]/g, ''));
  if (program) refuse(program[0]);
  let markup = text;
  for (const { index } of text.matchAll(MARK)) {
    PIECE.lastIndex = index;
    const [piece] = PIECE.exec(text) ?? refuse(text.slice(index));
    markup = markup.slice(0, index) + ' '.repeat(piece.length) + markup.slice(index + piece.length);
  }
  // Each line of a gallery becomes the address of a photo.
  for (const [, photos] of text.matchAll(/\{% <gallery[^>]*> %\}([\s\S]*?)\{% <\/gallery> %\}/g)) {
    const odd = photos.split('\n').find(line => /["'<>`]/.test(line));
    if (odd) refuse(odd.trim());
  }
  // Each one ends at the next sign, so none hides inside another. One that is not closed is a sign in the text, as in a<b.
  for (const { 0: tag, index } of [...markup.matchAll(/<[a-z!/?][^<>]*>?/gi)].reverse()) {
    if (!tag.endsWith('>')) text = `${text.slice(0, index)}&lt;${text.slice(index + 1)}`;
    else if (!HTML.test(tag)) refuse(tag);
  }
  return text;
}

module.exports = { onlyText };
