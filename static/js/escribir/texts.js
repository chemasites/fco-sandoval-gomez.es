// A text of the author: what it holds, and how it travels to and from the site.
import { parse, photosIn } from './markdown.js';

// The kinds of text, by the form that asks for each: its section on the site, its name, and the heading of its card when it
// has no page of its own.
export const KINDS = {
    'nuevo-articulo': { section: 'articulos', name: 'Artículo' },
    'nuevo-trabajo': { section: 'trabajos', name: 'Trabajo' },
    'nueva-investigacion': { section: 'investigacion', name: 'Investigación', card: 'Investigación' },
    'nueva-publicacion': { section: 'publicaciones', name: 'Publicación', card: 'Publicación en otro medio' },
};
export const kindOf = file => Object.keys(KINDS).find(kind => file.startsWith(`${KINDS[kind].section}/`));

// The fields of a form, as GitHub's own template describes them.
export const readForm = parts => parts.filter(({ id }) => id).map(({ id, type, attributes, validations }) => ({
    id, type, label: attributes.label, placeholder: attributes.placeholder, options: attributes.options, required: Boolean(validations?.required),
}));

// The cover first: his own choice, or the first photo of the text.
export const photosOf = ({ fields }) => [fields.image, ...photosIn(parse(fields.content ?? ''))].filter(Boolean);

// A post names a photo of the site without the first slash.
export const fromRoot = path => path.replace(/^images\//, '/images/');

const basic = value => {
    if (value.startsWith('"')) return JSON.parse(value);
    return value.startsWith("'") ? value.slice(1, -1) : value;
};

function frontMatter(source) {
    const values = {};
    for (const [, key, value] of source.matchAll(/^(\w+)[ \t]*=[ \t]*(\S.*?)[ \t]*$/gm)) values[key] ??= value;
    return values;
}

// The fields a form asks for, read from the file of a published post.
export function readPost(form, markdown) {
    const [, front, body] = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(markdown.replace(/\r\n/g, '\n'));
    const values = frontMatter(front);
    const fields = {};
    for (const { id, options } of form) {
        const value = values[id === 'link_url' ? 'url' : id];
        fields[id] = id === 'content' ? body.trim() : value === undefined ? '' : basic(value);
        if (options) fields[id] = options.find(option => option.toLowerCase() === fields[id].toLowerCase()) ?? '';
    }
    return fields;
}

// An issue of the author's page looks like one from GitHub's own form, plus a first line for the publishing script.
// The moment makes every sending a change, so sending the same text again also works.
const header = (file, moment) => `<!-- archivo: ${file || 'nuevo'} enviado: ${moment} -->`;

export function issueBody(form, { fields, file }, moment) {
    const value = ({ id, type }) => {
        const text = String(fields[id] ?? '').trim();
        if (!text) return '_No response_';
        if (id === 'image') return `![](${fromRoot(text)})`;
        return type === 'input' ? text.replace(/\s+/g, ' ') : text;
    };
    return [header(file, moment), ...form.map(field => `### ${field.label}\n\n${value(field)}`)].join('\n\n');
}

export const withdrawalBody = (file, moment) => `${header(file, moment)}\n\nRetirado de la web.`;

export const missing = (form, fields) => form.filter(({ id, required }) => required && !String(fields[id] ?? '').trim());

// After this long without an answer he can publish again: the answer may be lost.
const SLOW = 15 * 60 * 1000;

// Where a text is in its life: what he sent last ({ action, at, changed }), what the site answered (see `answer`) and what he
// has typed since. `onSite`: readers can see it, maybe as it was before.
export function stateOf({ sent, result, changed }, onSite) {
    if (sent && !result) {
        if (Date.now() - Date.parse(sent.at) > SLOW) return 'slow';
        return sent.action === 'withdraw' ? 'withdrawing' : 'publishing';
    }
    if (result && result.state !== 'publicado') return { error: 'rejected', fallo: 'failed', retirado: 'withdrawn' }[result.state];
    if (result && changed === sent.changed) return 'published';
    return onSite ? 'edited' : 'draft';
}

// What the publishing workflow has answered since the text was sent. Anyone can comment on a public issue, so only its
// own comments count, and only a link to this site.
export function answer(comments, origin) {
    const own = comments.filter(({ user }) => user?.login === 'github-actions[bot]');
    const states = own.flatMap(({ body }) => {
        const state = /<!-- estado: (\w+) -->/.exec(body)?.[1];
        if (!state) return [];
        return [{ state, link: state === 'publicado' ? body.match(/https?:\/\/[^\s)]+/g)?.find(url => url.startsWith(`${origin}/`)) : undefined, words: body.split('\n')[0].replace(/^No se ha publicado: /, '') }];
    });
    return states.at(-1) ?? null;
}
