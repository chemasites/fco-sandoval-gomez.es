// The text of a post: Markdown and Zola components in the file, a ProseMirror document on the page.
import { MarkdownIt, MarkdownParser, MarkdownSerializer, Schema, defaultMarkdownSerializer } from '../vendor/prosemirror.js';

const escapeAttribute = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const readAttribute = (tag, name) => (new RegExp(`\\b${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export const schema = new Schema({
    nodes: {
        doc: { content: 'block+' },
        paragraph: { content: 'inline*', group: 'block prose', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
        heading: {
            attrs: { level: { default: 2 } },
            content: 'inline*',
            group: 'block prose',
            defining: true,
            parseDOM: [{ tag: 'h1', attrs: { level: 2 } }, { tag: 'h2', attrs: { level: 2 } }, { tag: 'h3', attrs: { level: 3 } }, { tag: 'h4', attrs: { level: 3 } }],
            toDOM: node => [`h${node.attrs.level}`, 0],
        },
        blockquote: { content: 'paragraph+', group: 'block prose', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
        bullet_list: { content: 'list_item+', group: 'block prose', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
        ordered_list: {
            attrs: { order: { default: 1 } },
            content: 'list_item+',
            group: 'block prose',
            parseDOM: [{ tag: 'ol' }],
            toDOM: node => ['ol', node.attrs.order === 1 ? {} : { start: node.attrs.order }, 0],
        },
        list_item: { content: 'paragraph', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
        // `source` is the line as it was in the file, kept until the photo changes.
        photo: {
            attrs: { src: { default: '' }, alt: { default: '' }, source: { default: null } },
            group: 'block',
            atom: true,
            draggable: true,
            parseDOM: [{ tag: 'img[data-photo]', getAttrs: img => ({ src: img.getAttribute('data-photo'), alt: img.alt }) }],
            toDOM: node => ['img', { 'data-photo': node.attrs.src, src: node.attrs.src, alt: node.attrs.alt }],
        },
        beside: {
            attrs: { side: { default: 'left' } },
            content: 'photo prose+',
            group: 'block',
            defining: true,
            isolating: true,
            parseDOM: [{ tag: 'div[data-side]', getAttrs: div => ({ side: div.getAttribute('data-side') }) }],
            toDOM: node => ['div', { class: `media-block media-${node.attrs.side}`, 'data-side': node.attrs.side }, 0],
        },
        // What the page cannot edit is shown as a block and goes back to the file untouched.
        gallery: { attrs: { text: {}, images: { default: [] } }, group: 'block', atom: true, toDOM: () => ['div'] },
        raw: { attrs: { text: {} }, group: 'block', atom: true, toDOM: node => ['pre', node.attrs.text] },
        text: { group: 'inline' },
        hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
    },
    marks: {
        link: {
            attrs: { href: {} },
            inclusive: false,
            parseDOM: [{ tag: 'a[href]', getAttrs: link => /^(https?:|mailto:|\/)/.test(link.getAttribute('href')) && { href: link.getAttribute('href') } }],
            toDOM: mark => ['a', { href: mark.attrs.href }, 0],
        },
        strong: {
            parseDOM: [
                // Google Docs wraps a whole paste in <b style="font-weight:normal">.
                { tag: 'b', getAttrs: b => b.style.fontWeight !== 'normal' && null },
                { tag: 'strong' },
                { style: 'font-weight', getAttrs: value => /^(bold|[6-9]00)$/.test(value) && null },
            ],
            toDOM: () => ['strong', 0],
        },
        em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
    },
});

const parser = new MarkdownParser(schema, MarkdownIt('commonmark', { html: true }), {
    paragraph: { block: 'paragraph' },
    blockquote: { block: 'blockquote' },
    bullet_list: { block: 'bullet_list' },
    ordered_list: { block: 'ordered_list', getAttrs: token => ({ order: Number(token.attrGet('start') ?? 1) }) },
    list_item: { block: 'list_item' },
    heading: {
        block: 'heading',
        getAttrs: token => {
            if (!['h2', 'h3'].includes(token.tag)) throw new Error(`No ${token.tag} in the page`);
            return { level: Number(token.tag[1]) };
        },
    },
    hardbreak: { node: 'hard_break' },
    em: { mark: 'em' },
    strong: { mark: 'strong' },
    link: { mark: 'link', getAttrs: token => ({ href: token.attrGet('href') }) },
});

const raw = text => schema.nodes.raw.create({ text });

// Zola reads tables and struck text, as this reader does. The other three it reads and this one does not.
const html = MarkdownIt({ html: true });
const shape = markdown => html.render(markdown).replace(/\s+/g, ' ').replace(/<li> ?<p>/g, '<li>').replace(/<\/p> ?<\/li>/g, '</li>').replace(/> </g, '><').trim();
const NOTE_TASK_OR_ATTRIBUTE = /(?:^|[^\\])\[\^[^\]]+\]|^\s*[-*+] \[[ xX]\] |^#+ .*\{[^}]*\}\s*$/m;
const LINK_DEFINED_ELSEWHERE = /^ {0,3}\[[^\]^][^\]]*\]: /m;

function prose(source) {
    const read = text => {
        const doc = parser.parse(text);
        doc.check();
        if (NOTE_TASK_OR_ATTRIBUTE.test(text) || shape(serialize(doc)) !== shape(text)) throw new Error('It would come back different');
        return doc.content.content;
    };
    try { return read(source); } catch { /* Keep as it is only the part that the page cannot give back the same. */ }
    if (LINK_DEFINED_ELSEWHERE.test(source)) return [raw(source)];
    const lines = source.split('\n');
    const starts = html.parse(source, {}).filter(({ level, map }) => !level && map).map(({ map }) => map[0]);
    return starts.map((start, index) => lines.slice(start, starts[index + 1]).join('\n').trim()).flatMap(part => {
        try { return read(part); } catch { return [raw(part)]; }
    });
}

function photo(line) {
    const markdown = /^!\[((?:\\.|[^\]\\])*)\]\((\S+?)\)$/.exec(line);
    if (markdown) return schema.nodes.photo.create({ src: markdown[2], alt: html.utils.unescapeAll(markdown[1]), source: line });
    if (!/^<img\b[^>]*\bsrc="[^"]+"[^>]*>$/i.test(line)) return null;
    return schema.nodes.photo.create({ src: readAttribute(line, 'src'), alt: readAttribute(line, 'alt'), source: line });
}

function component(name, lines) {
    const inside = lines.slice(1, -1);
    if (name === 'gallery') return schema.nodes.gallery.create({ text: lines.join('\n'), images: inside.map(line => line.trim()).filter(Boolean) });
    const side = readAttribute(lines[0], 'align') || 'left';
    try {
        const block = schema.nodes.beside.create({ side }, blocks(inside));
        block.check();
        return block;
    } catch {
        return raw(lines.join('\n'));
    }
}

function blocks(lines) {
    const found = [];
    let text = [];
    const flush = () => {
        const source = text.join('\n').trim();
        text = [];
        if (source) found.push(...prose(source));
    };
    for (let at = 0; at < lines.length; at += 1) {
        const line = lines[at].trim();
        const opening = /^\{%\s*<(media|gallery)\b[^>]*>\s*%\}$/.exec(line);
        const closing = opening && lines.findIndex((other, index) => index > at && new RegExp(`^\\{%\\s*</${opening[1]}>\\s*%\\}$`).test(other.trim()));
        const image = photo(line);
        if (closing > at) {
            flush();
            found.push(component(opening[1], lines.slice(at, closing + 1)));
            at = closing;
        } else if (image) {
            flush();
            found.push(image);
        } else if (/^\{[{%#].*[}%#]\}$/.test(line)) {
            flush();
            found.push(raw(line));
        } else {
            text.push(lines[at]);
        }
    }
    flush();
    return found;
}

export function parse(markdown) {
    const found = blocks(markdown.replace(/\r\n/g, '\n').split('\n'));
    return schema.nodes.doc.create(null, found.length ? found : [schema.nodes.paragraph.create()]);
}

// How many photos of a document say nothing to who cannot see them.
export function undescribedIn(doc) {
    let count = 0;
    doc.descendants(node => { if (node.type === schema.nodes.photo && !node.attrs.alt?.trim()) count += 1; });
    return count;
}

// The addresses of the photos of a document, in order.
export function photosIn(doc) {
    const found = [];
    doc.descendants(node => { if (node.type === schema.nodes.photo) found.push(node.attrs.src); });
    return found;
}

const { paragraph, heading, blockquote, ordered_list, list_item, hard_break } = defaultMarkdownSerializer.nodes;

// Signs with a meaning at the start of a line, and { for Zola, which reads it before Markdown does and ignores backslashes.
const entity = sign => `&#${sign.charCodeAt(0)};`;
const plainStart = text => text.replace(/^(\s*)([-+>=]|#{1,6}(?=\s|$))/, (_, space, sign) => space + entity(sign) + sign.slice(1))
    .replace(/^(\s*\d+)([.)])(?=\s|$)/, (_, number, sign) => number + entity(sign));
const plain = text => text.replace(/&(?=#?\w+;)/g, '&amp;').replace(/\{/g, entity('{'));
const verbatim = (state, node) => {
    state.text(node.attrs.text, false);
    state.closeBlock(node);
};
const serializer = new MarkdownSerializer({
    paragraph,
    heading,
    blockquote,
    bullet_list: (state, node) => state.renderList(node, '  ', () => '- '),
    ordered_list,
    list_item,
    hard_break,
    gallery: verbatim,
    raw: verbatim,
    photo(state, node) {
        const { src, alt, source } = node.attrs;
        state.text(source ?? `![${plain(alt).replace(/[[\]\\]/g, '\\$&')}](${src})`, false);
        state.closeBlock(node);
    },
    beside(state, node) {
        state.text(`{% <media align="${escapeAttribute(node.attrs.side)}"> %}\n${serialize(node)}\n{% </media> %}`, false);
        state.closeBlock(node);
    },
    text(state, { text }, parent, index) {
        const starts = !index || parent.child(index - 1).type === schema.nodes.hard_break;
        state.text(starts ? plainStart(plain(text)) : plain(text));
    },
}, {
    ...defaultMarkdownSerializer.marks,
    link: {
        open: () => '[',
        close: (state, { attrs }) => `](${attrs.href.replace(/[\s{}]/g, encodeURIComponent).replace(/[()]/g, '\\$&')})`,
        mixable: true,
    },
}, { escapeExtraCharacters: /</g });

export function serialize(doc) {
    return serializer.serialize(doc, { tightLists: true }).replace(/\n{3,}/g, '\n\n').trim();
}
