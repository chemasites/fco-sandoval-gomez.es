// A text of the author: what it holds, and how it travels to and from the site.

// A form as GitHub's own template describes it.
export const readForm = parts => ({
    fields: parts.filter(({ id }) => id).map(({ id, type, attributes, validations }) => ({
        id, type, label: attributes.label, placeholder: attributes.placeholder, options: attributes.options, required: Boolean(validations?.required),
    })),
});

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
    for (const { id, options } of form.fields) {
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
        if (id === 'image') return `![](${text.replace(/^images\//, '/images/')})`;
        return type === 'input' ? text.replace(/\s+/g, ' ') : text;
    };
    return [header(file, moment), ...form.fields.map(field => `### ${field.label}\n\n${value(field)}`)].join('\n\n');
}

export const withdrawalBody = (file, moment) => `${header(file, moment)}\n\nRetirado de la web.`;

export function missing(form, fields) {
    return form.fields.filter(({ id, required }) => required && !String(fields[id] ?? '').trim());
}

// What the publishing workflow has answered since the text was sent. Anyone can comment on a public issue, so only its
// own comments count, and only a link to this site.
export function answer(comments, origin) {
    const own = comments.filter(({ user }) => user?.login === 'github-actions[bot]');
    const states = own.flatMap(({ body, created_at: at }) => {
        const state = /<!-- estado: (\w+) -->/.exec(body)?.[1];
        if (!state) return [];
        return [{ state, at, link: state === 'publicado' ? body.match(/https?:\/\/[^\s)]+/g)?.find(url => url.startsWith(`${origin}/`)) : undefined, words: body.split('\n')[0].replace(/^No se ha publicado: /, '') }];
    });
    return states.at(-1) ?? null;
}
