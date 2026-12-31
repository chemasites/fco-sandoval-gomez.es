// The texts the author has at hand: in the private repository, and in this browser until they get there.
import { GitHubError } from './github.js';

const RETRY = 15000;
const LOCAL = 'escribir:';

// Saves when he stops typing for `saveAfter` milliseconds, and not more than once in `saveEvery`: GitHub allows 500 writes an
// hour, photos included.
export function openDesk({ drafts, saveAfter, saveEvery, onChange, onCopied }) {
    // id -> { text, sha, state, revision, savedAt, sent }. State: saved, waiting, offline or refused.
    // `sent` is the last version that left this browser: the answer may not have arrived. `past` holds the versions that this
    // one replaced: GitHub may show an old one for a moment.
    const entries = new Map();
    const timers = new Map();
    let last = Promise.resolve();

    // GitHub refuses two writes to one repository at the same time.
    const inOrder = task => {
        last = last.then(task, task);
        return last;
    };
    const pathOf = id => `textos/${id}.json`;
    const write = text => new TextEncoder().encode(JSON.stringify(text, null, 2));

    const local = {
        keep(id) {
            const { text, sha, sent } = entries.get(id);
            try { localStorage.setItem(LOCAL + id, JSON.stringify({ text, sha, sent })); } catch { /* It still goes to the repository. */ }
        },
        drop(id) {
            try { localStorage.removeItem(LOCAL + id); } catch { /* Nothing was kept. */ }
        },
        all() {
            try {
                return Object.keys(localStorage).filter(key => key.startsWith(LOCAL)).map(key => JSON.parse(localStorage.getItem(key)));
            } catch {
                return [];
            }
        },
    };

    // Null when another device deleted it.
    async function fetchText(id) {
        const found = await drafts.look(pathOf(id)).catch(error => {
            if (error.status === 404) return null;
            throw error;
        });
        if (!found) return null;
        const { sha, content } = found;
        const bytes = Uint8Array.from(atob(content.replace(/\n/g, '')), char => char.charCodeAt(0));
        return { sha, text: JSON.parse(new TextDecoder().decode(bytes)) };
    }

    function schedule(id, wait) {
        clearTimeout(timers.get(id));
        timers.set(id, setTimeout(() => save(id), wait));
    }

    function set(id, change) {
        Object.assign(entries.get(id), change);
        onChange(id);
    }

    const inOneOrder = (key, value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort()) : value);
    const flat = text => JSON.stringify(text, inOneOrder);
    const isMine = (theirs, { text, sent }) => [sent, flat(text)].includes(flat(theirs.text));
    const setVersion = (entry, sha) => {
        entry.past = new Set(entry.past).add(entry.sha);
        entry.sha = sha;
    };

    // Two devices changed the same text: both versions stay.
    async function keepBoth(id, theirs) {
        const mine = entries.get(id).text;
        entries.set(id, { ...theirs, state: 'saved', revision: 0 });
        local.drop(id);
        const copy = { ...mine, id: `${id}-${Date.now().toString(36)}`, copy: true, file: mine.file ?? theirs.text.file, issue: mine.issue ?? theirs.text.issue, live: theirs.text.live ?? mine.live };
        put(copy);
        onCopied(id, copy);
        return 'copied';
    }

    async function save(id) {
        clearTimeout(timers.get(id));
        const entry = entries.get(id);
        if (!entry || entry.state === 'saved') return undefined;
        return inOrder(async () => {
            // The one before it in the queue may have put another version in its place.
            if (entries.get(id) !== entry || entry.state === 'saved') return undefined;
            const { text, sha, revision } = entry;
            entry.sent = flat(text);
            local.keep(id);
            try {
                setVersion(entry, await drafts.write(pathOf(id), write(text), `Guarda ${text.fields.title || 'un texto sin título'}`, sha));
                entry.savedAt = Date.now();
                if (entry.revision === revision) {
                    local.drop(id);
                    set(id, { state: 'saved' });
                } else {
                    local.keep(id);
                    schedule(id, saveEvery);
                }
            } catch (error) {
                const { status } = error instanceof GitHubError ? error : { status: 0 };
                if (status === 409 || status === 422) {
                    const theirs = await fetchText(id).catch(() => undefined);
                    if (theirs && theirs.sha !== sha && !isMine(theirs, entry)) return keepBoth(id, theirs);
                    if (theirs !== undefined) entry.sha = theirs?.sha;
                    schedule(id, saveAfter);
                } else {
                    // A private repository answers 404 to a key that cannot see it. 403 and 429 ask to slow down.
                    set(id, { state: [401, 404].includes(status) ? 'refused' : 'offline' });
                    schedule(id, [403, 429].includes(status) ? 4 * RETRY : RETRY);
                }
            }
            return undefined;
        });
    }

    function put(text) {
        if (!entries.has(text.id)) entries.set(text.id, { revision: 0 });
        const entry = entries.get(text.id);
        Object.assign(entry, { text, state: 'waiting', revision: entry.revision + 1 });
        local.keep(text.id);
        schedule(text.id, Math.max(saveAfter, (entry.savedAt ?? 0) + saveEvery - Date.now()));
        onChange(text.id);
    }

    window.addEventListener('online', () => entries.forEach((entry, id) => { if (entry.state === 'offline') save(id); }));

    return {
        entries,
        inOrder,
        put,
        save,
        // Resolves to what went wrong, if anything: what this browser kept is there in any case.
        async load() {
            let problem = null;
            try {
                const files = await drafts.look('textos');
                const ids = files.map(({ name }) => name).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5));
                await Promise.all(ids.map(async id => entries.set(id, { ...await fetchText(id), state: 'saved', revision: 0 })));
            } catch (error) {
                // The folder appears with the first text.
                if (error.status !== 404) problem = error;
            }
            for (const { text, sha, sent } of local.all()) {
                const theirs = entries.get(text.id);
                entries.set(text.id, { text, sha: problem ? sha : theirs?.sha, sent, state: 'waiting', revision: 0 });
                if (theirs && theirs.sha !== sha && !isMine(theirs, { text, sent })) await keepBoth(text.id, theirs);
                else save(text.id);
            }
            return problem;
        },
        // What another device did with this text while it was open here: same, changed or gone.
        async refresh(id) {
            const entry = entries.get(id);
            const look = () => fetchText(id).catch(() => undefined);
            const isStill = () => entries.get(id) === entry && entry.state === 'saved';
            if (!entry || !isStill()) return 'same';
            let theirs = await look();
            if (theirs === null) {
                // GitHub may take a moment to show a file that was just written.
                await new Promise(done => setTimeout(done, 1500));
                theirs = await look();
            }
            if (theirs === undefined || !isStill()) return 'same';
            if (theirs === null) {
                entries.delete(id);
                onChange(id);
                return 'gone';
            }
            if (theirs.sha === entry.sha || entry.past?.has(theirs.sha)) return 'same';
            setVersion(entry, theirs.sha);
            set(id, { text: theirs.text });
            return 'changed';
        },
        async remove(id) {
            clearTimeout(timers.get(id));
            await inOrder(async () => {
                const { sha, text } = entries.get(id);
                if (sha) await drafts.remove(pathOf(id), `Quita ${text.fields.title || 'un texto sin título'}`, sha).catch(error => { if (error.status !== 404) throw error; });
            });
            entries.delete(id);
            local.drop(id);
        },
    };
}
