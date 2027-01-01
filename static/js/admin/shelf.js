// The texts the author has at hand in a site without a repository for drafts: what he types stays in this browser, and a draft
// that he saves is a post with `draft = true` in the repository of the site, which every device can read. It answers to the
// same calls as desk.js.
import { KINDS } from './kinds.js';
import { isSame, postOf, posts } from './states.js';
import { readPost } from './texts.js';

const LOCAL = 'admin:';
const idOf = file => file.replace('/', '-').replace(/\.md$/, '');

export function openShelf({ site, onChange, onCopied }) {
    const entries = new Map();

    const keep = text => { try { localStorage.setItem(LOCAL + text.id, JSON.stringify({ text })); } catch { /* It lasts while the page is open. */ } };
    const drop = id => { try { localStorage.removeItem(LOCAL + id); } catch { /* Nothing was kept. */ } };
    function kept() {
        try {
            return Object.keys(localStorage).filter(key => key.startsWith(LOCAL)).map(key => JSON.parse(localStorage.getItem(key)).text);
        } catch {
            return [];
        }
    }

    function put(text) {
        entries.set(text.id, { text, state: 'here' });
        keep(text);
        onChange(text.id);
    }

    // The list of the page has what is on the web, so only the other files can be drafts.
    async function readDrafts() {
        // One that was taken off since the page was made is still in that list.
        const stored = Array.from(entries.values(), ({ text }) => text).filter(text => text.stored);
        const onWeb = new Set(Array.from(posts.values()).filter(post => !stored.some(text => isSame(text, post))).map(({ file }) => file));
        const found = await Promise.all(Object.entries(KINDS).map(async ([kind, { section, fields }]) => {
            const files = (await site.look(`content/${section}`)).map(({ name }) => `${section}/${name}`).filter(file => /\/\d{4}-.*\.md$/.test(file) && !onWeb.has(file));
            return Promise.all(files.map(async file => {
                const markdown = await (await site.file(`content/${file}`)).text();
                if (!/^draft = true$/m.test(markdown.split(/^\+\+\+$/m)[1] ?? '')) return null;
                const issue = Number(/^source_issue = (\d+)$/m.exec(markdown)?.[1]) || undefined;
                /** @type {Record<string, string>} */
                const values = readPost(fields, markdown);
                if (/^undated = true$/m.test(markdown)) values.date = '';
                return { id: idOf(file), kind, file, issue, fields: values, base: { ...values }, changed: '', stored: true, live: false };
            }));
        }));
        return found.flat().filter(Boolean);
    }

    const flat = ({ kind }, fields) => JSON.stringify(KINDS[kind].fields.map(({ id }) => String(fields?.[id] ?? '').trim().replace(/\s+/g, ' ')));
    const isEqual = (text, one, other) => flat(text, one) === flat(text, other);
    const isMatch = (text, draft) => text.file === draft.file || Boolean(text.issue && text.issue === draft.issue);

    // What the repository says of a text of this browser: same, changed, gone, or copied when both have changed. `base` is the
    // draft that he started from.
    function merge(id, drafts) {
        const { text } = entries.get(id);
        if (text.sent && !text.result) return 'same';
        const draft = drafts.find(one => isMatch(text, one));
        if (!text.stored) {
            if (!draft) return 'same';
            // It was on the web when this browser last knew, and another device took it off.
            const base = text.changed === text.sent?.changed ? text.fields : undefined;
            Object.assign(text, { stored: true, live: false, sent: undefined, result: undefined, base });
        }
        const isUntouched = isEqual(text, text.fields, text.base);
        if (!draft) {
            if (isUntouched) {
                entries.delete(id);
                drop(id);
                return 'gone';
            }
            // Deleted or published on another device. What he typed here stays, as a text of its own or as changes of the post.
            Object.assign(text, { stored: false, sent: undefined, result: undefined, live: undefined });
            if (!postOf(text)) Object.assign(text, { file: undefined, live: false });
            keep(text);
            return 'changed';
        }
        const { file, issue = text.issue, fields } = draft;
        const isNews = Boolean(text.base) && !isEqual(text, fields, text.base) && !isEqual(text, fields, text.fields);
        if (isNews && !isUntouched) {
            entries.delete(id);
            drop(id);
            entries.set(draft.id, { text: draft, state: 'saved' });
            const copy = { id: `${id}-${Date.now().toString(36)}`, kind: text.kind, fields: text.fields, changed: text.changed, copy: true, live: false };
            put(copy);
            onCopied(id, copy);
            return 'copied';
        }
        Object.assign(text, { file, issue, base: fields });
        if (isNews) text.fields = { ...fields };
        keep(text);
        return isNews ? 'changed' : 'same';
    }

    return {
        entries,
        put,
        // What he types is here at once. Before he sends it, page.js asks `refresh` for news.
        save: async () => undefined,
        async refresh(id) {
            const { text } = entries.get(id) ?? {};
            if (!text?.file && !text?.issue) return 'same';
            const drafts = await readDrafts().catch(() => null);
            if (!drafts || !entries.has(id)) return 'same';
            const news = merge(id, drafts);
            if (news !== 'same') onChange(id);
            return news;
        },
        // Resolves to what went wrong, if anything: what this browser kept is there in any case.
        async load() {
            for (const text of kept()) entries.set(text.id, { text, state: 'here' });
            let drafts;
            try {
                drafts = await readDrafts();
            } catch (error) {
                return error;
            }
            for (const id of Array.from(entries.keys())) {
                merge(id, drafts);
                const text = entries.get(id)?.text;
                // Nothing of his own is left in it: the draft of the repository takes its place.
                if (text?.stored && !(text.sent && !text.result) && isEqual(text, text.fields, text.base)) {
                    entries.delete(id);
                    drop(id);
                }
            }
            const mine = Array.from(entries.values(), ({ text }) => text).filter(({ copy }) => !copy);
            for (const draft of drafts) if (!mine.some(text => isMatch(text, draft))) entries.set(draft.id, { text: draft, state: 'saved' });
            return null;
        },
        async remove(id) {
            entries.delete(id);
            drop(id);
        },
    };
}
