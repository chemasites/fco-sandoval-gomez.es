// A text of the author: what it holds, and how it travels to and from the site.
import { parse, photosIn } from './markdown.js';

/**
 * A text as the panel holds it, in this browser and in the drafts repository.
 * @typedef {object} Text
 * @property {string} id  Its address in the panel, after the #.
 * @property {string} kind  A kind of folio.json.
 * @property {Record<string, string>} fields  What he has written, by the id of each field.
 * @property {string} changed  When he typed last. Empty if he has only looked.
 * @property {string} [file]  Its post, as section/2027-01-01-name.md, when it is on the site.
 * @property {number} [issue]  The issue that carries it, from the first sending on.
 * @property {{ action: string, at: string, changed: string, again?: boolean, link?: string, fields?: Record<string, string> }} [sent]
 *   The last sending: what for, when, and the `changed` it had. `again`: it was on the web already.
 * @property {{ state: string, link?: string, words?: string, savedAt?: string, isUnseen?: boolean }} [result]
 *   The answer to that sending. `isUnseen`: done, and this page could not see it on the web.
 * @property {boolean} [live]  Readers can see it, as the last answer says.
 * @property {boolean} [stored]  The site has its file, out of sight.
 * @property {boolean} [copy]  Another version of the same text, made when two devices changed it at once.
 * @property {Record<string, string>} [base]  Without a drafts repository: the fields that the stored file has.
 */

export const kindOf = (kinds, file) => Object.keys(kinds).find(kind => file.startsWith(`${kinds[kind].section}/`));

// Some kinds have no title of their own: a concert is called by its city and its place. content-creator.js does the same.
export const titleOf = (kind, fields) => (kind?.title_from ? kind.title_from.map(id => fields[id]?.trim()).filter(Boolean).join(', ') : fields.title ?? '');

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
export function readPost(fields, markdown) {
    const [, front, body] = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n?([\s\S]*)$/.exec(markdown.replace(/\r\n/g, '\n'));
    const values = frontMatter(front);
    const text = {};
    for (const { id, options } of fields) {
        const value = values[id];
        text[id] = id === 'content' ? body.trim() : value === undefined ? '' : basic(value);
        if (options) text[id] = options.find(option => option.toLowerCase() === text[id].toLowerCase()) ?? '';
    }
    return text;
}

// The first line tells the publisher which post this is, of which kind, and when: the moment makes every sending a change,
// so sending the same text again also works. Each field follows under its id, with the content last.
const header = ({ file, kind }, moment, mark = '') => `<!-- archivo: ${file || 'nuevo'} tipo: ${kind} enviado: ${moment}${mark} -->`;

export function issueBody(fields, text, moment, { draft = false } = {}) {
    const value = ({ id }) => {
        const words = String(text.fields[id] ?? '').trim();
        return id === 'content' ? words : words.replace(/\s+/g, ' ');
    };
    return [header(text, moment, draft ? ' borrador' : ''), ...fields.filter(field => value(field)).map(field => `### ${field.id}\n\n${value(field)}`)].join('\n\n');
}

export const withdrawalBody = (text, moment) => `${header(text, moment)}\n\nRetirado de la web.`;

export const deletionBody = (text, moment) => `${header(text, moment)}\n\nBorrado.`;

// A draft may be half written, but its file needs a name: a title, and the date when that is the day of an event.
export const draftNeeds = ({ fields, title_from: titleFrom = ['title'] }) => fields.filter(({ id, required }) => id === titleFrom[0] || (id === 'date' && required));

export const missing = (form, fields) => form.filter(({ id, required }) => required && !String(fields[id] ?? '').trim());

// He writes www.example.com, and an address needs its beginning.
export const fullAddress = value => (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(value) ? `https://${value}` : value);

// The browser lets him type anything in a number. content-creator.js admits the same.
export const wrongNumber = (form, fields) => form.find(({ id, type }) => type === 'number' && fields[id] && !/^\d+(\.\d{1,2})?$/.test(fields[id]));

// After this long without an answer he can publish again: the answer may be lost.
export const SLOW = 15 * 60 * 1000;

export const DOING = { publish: 'publishing', withdraw: 'withdrawing', draft: 'storing', delete: 'deleting' };

// Where a text is in its life: what he sent last ({ action, at, changed }, with `again` when it was on the site already), what
// the site answered (see `answer`) and what he has typed since. `onSite`: readers can see it, maybe as it was before.
export function stateOf({ sent, result, changed, stored }, onSite) {
    if (sent && !result) {
        if (Date.now() - Date.parse(sent.at) > SLOW) return 'slow';
        return sent.again ? 'updating' : DOING[sent.action];
    }
    if (stored && (result ? result.state === 'guardado' && changed === sent.changed : !changed)) return 'stored';
    if (result?.state === 'guardado') return 'draft';
    if (result && result.state !== 'publicado') return { error: 'rejected', fallo: 'failed', retirado: 'withdrawn' }[result.state];
    if (result && changed === sent.changed) return sent.again ? 'updated' : 'published';
    return onSite ? 'edited' : 'draft';
}

const UPLOADING = '<!-- paso: subiendo -->';

// What the publishing workflow has answered since the text was sent. Anyone can comment on a public issue, so only its
// own comments count, and only a link to this site. `isUploading`: the text is saved and on its way to the web,
// since `savedAt`.
export function answer(comments, origin) {
    const own = comments.filter(({ user }) => user?.login === 'github-actions[bot]');
    const states = own.flatMap(({ body, created_at: at }) => {
        const state = /<!-- estado: (\w+) -->/.exec(body)?.[1];
        if (!state) return [];
        const address = body.match(/https?:\/\/[^\s)]+/g)?.find(url => url.startsWith(`${origin}/`));
        return [{
            state,
            at,
            isUploading: body.includes(UPLOADING),
            link: state === 'publicado' ? address : undefined,
            words: body.split('\n')[0].replace(/^No se ha publicado: /, ''),
        }];
    });
    const savedAt = own.filter(({ body }) => body.includes(UPLOADING)).at(-1)?.updated_at;
    return states.length ? { ...states.at(-1), savedAt } : null;
}
