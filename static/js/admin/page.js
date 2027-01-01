// The author's page: which text is open, and what happens to a text he publishes.
import { openDesk } from './desk.js';
import { find, page } from './dom.js';
import { connect } from './github.js';
import { KINDS, SUPPORT } from './kinds.js';
import { openList } from './list.js';
import { openPhotos } from './photos.js';
import { openSheet } from './sheet.js';
import { openShelf } from './shelf.js';
import { isOnWeb, progressOf, setProgress, stepsOf } from './progress.js';
import { describe, isAsPublished, isListed, isLive, isSame, lifeOf, postOf, posts } from './states.js';
import { DOING, SLOW, answer, deletionBody, draftNeeds, issueBody, kindOf, missing, photosOf, readPost, titleOf, withdrawalBody, wrongNumber } from './texts.js';

// GitHub takes 65,536 characters in an issue.
const LONGEST = 65000;
// A list left open for longer than this may miss what another device did.
const STALE = 10 * 60 * 1000;

const { api, site: siteName, siteKey, drafts: draftsName, draftsKey, lookEvery, saveAfter, saveEvery } = page.dataset;
const site = connect({ api, repository: siteName, key: siteKey });
// Without it, drafts are posts of the site that Zola leaves out.
const drafts = draftsName && connect({ api, repository: draftsName, key: draftsKey });

// Texts on their way to GitHub, by their id: { text, state }.
const sending = new Map();

const drawText = id => {
    drawList();
    if (sheet.text?.id === id) sheet.drawSaved();
};
const onCopied = (id, copy) => {
    if (sheet.text?.id === id) {
        history.replaceState(null, '', `#${copy.id}`);
        sheet.rename(copy);
    }
    watch(id);
    watch(copy.id);
    notice('Este borrador también se ha editado en otro dispositivo. Se han guardado las dos versiones.');
};
const desk = !drafts ? openShelf({ site, onChange: drawText, onCopied }) : openDesk({
    drafts,
    saveAfter: Number(saveAfter),
    saveEvery: Number(saveEvery),
    onChange: drawText,
    onCopied,
});
const photos = openPhotos({ drafts: drafts || site, onChange: () => sheet.photoChanged() });
const list = openList({ desk, photos });
const sheet = openSheet({ desk, photos, hasShelf: !drafts, sendingState: id => sending.get(id)?.state });

// Not while a text covers it.
const drawList = () => { if (!sheet.text) list.draw(); };

function notice(words) {
    find('.desk-notice').textContent = words;
    if (sheet.text) sheet.message(words);
}

// What is open

function showHome() {
    if (sheet.text) desk.save(sheet.text.id);
    sheet.close();
    find('.desk-home').hidden = false;
    document.title = 'Escribir';
    drawList();
}

const wanted = () => decodeURIComponent(location.hash.slice(1));
// Until his drafts are here, a post of the site may have changes of his that nobody knows of.
let isLoaded = false;

async function route() {
    const id = wanted();
    if (id === sheet.text?.id) return;
    // He has gone on to something else, so the news of the last one is old.
    if (id && find('.desk-notice').textContent === news) find('.desk-notice').textContent = '';
    const post = posts.get(id);
    const known = sending.get(id)?.text ?? desk.entries.get(id)?.text ?? (post && list.workingCopy(post));
    const kind = /^crear-(\w+)$/.exec(id)?.[1];
    if (!isLoaded && id && !KINDS[kind]) return;
    if (KINDS[kind]) {
        const text = { id: `nuevo-${Date.now().toString(36)}`, kind, fields: Object.fromEntries(KINDS[kind].fields.map(field => [field.id, ''])), changed: '' };
        history.replaceState(null, '', `#${text.id}`);
        sheet.show(text);
        find('.desk-sheet :is(.desk-title:not([hidden] *), .desk-fields [data-field])').focus();
    } else if (known) {
        sheet.show(known);
        catchUp(known.id);
    } else if (post) {
        await openPost(id, post);
    } else {
        history.replaceState(null, '', location.pathname);
        showHome();
    }
}

async function openPost(id, { file, issue }) {
    const kind = kindOf(KINDS, file);
    notice('Cargando…');
    try {
        const markdown = await (await site.file(`content/${file}`)).text();
        // He may have opened another text in the meantime.
        if (wanted() !== id) return;
        notice('');
        sheet.show({ id, kind, file, issue, fields: readPost(KINDS[kind].fields, markdown), changed: '' });
    } catch {
        if (wanted() !== id) return;
        history.replaceState(null, '', location.pathname);
        notice('No se ha podido abrir el texto. Inténtalo de nuevo en un momento.');
    }
}

// Brings in what another device did with the open text.
async function catchUp(id) {
    const news = await desk.refresh(id);
    if (sheet.text?.id !== id) return news;
    if (news === 'changed') {
        sheet.show(desk.entries.get(id).text);
        watch(id);
    } else if (news === 'gone') {
        sheet.close();
        location.hash = '';
        notice('Ese borrador se ha publicado o se ha borrado en otro dispositivo. Recarga la página para ver la lista al día.');
    }
    return news;
}

// Publishing

// False when another device has a different version: he must see it first.
async function isLatest(id) {
    const kept = await desk.save(id);
    // GitHub takes a version only on top of the latest one.
    if (kept) return kept === 'saved';
    const news = await catchUp(id);
    if (news === 'changed') sheet.message('Este borrador se ha editado en otro dispositivo. Revísalo y vuelve a publicar.');
    return news === 'same';
}

async function send(action) {
    const { text } = sheet;
    if (sending.has(text.id)) return;
    const form = KINDS[text.kind].fields;
    const needed = { publish: form, draft: draftNeeds(KINDS[text.kind]) }[action] ?? [];
    const left = missing(action === 'draft' ? needed.map(field => ({ ...field, required: true })) : needed, text.fields);
    if (left.length) {
        sheet.askFor(left, action === 'draft' ? 'guardarlo' : undefined);
        return;
    }
    const wrong = needed.length && wrongNumber(form, text.fields);
    if (wrong) {
        sheet.askAgain(wrong);
        return;
    }
    const again = action === 'publish' && isLive(text);
    const state = again ? 'updating' : DOING[action];
    const before = progressOf(text);
    setProgress(text, { step: 0 });
    sending.set(text.id, { text, state });
    sheet.message('Enviando…', { tone: 'wait', steps: stepsOf(text, state) });
    sheet.drawActions();
    try {
        if (!(await isLatest(text.id))) return;
        if (!(await photos.settled(() => photosOf(text)))) {
            sheet.message('Hay una foto sin subir. Súbela de nuevo o quítala, y vuelve a publicar.');
            return;
        }
        const moment = new Date().toISOString();
        // What the repository will have: without it, a text taken off with changes in it would look finished.
        const isWhole = action === 'draft' || (action === 'withdraw' && (!text.changed || isAsPublished(text)));
        text.changed ||= moment;
        // What he types from here on is not in what is sent.
        const { changed } = text;
        const fields = { ...text.fields, image: photosOf(text)[0] ?? '' };
        const body = { withdraw: withdrawalBody, delete: deletionBody }[action]?.(text, moment) ?? issueBody(form, { ...text, fields }, moment, { draft: action === 'draft' });
        if (body.length > LONGEST) {
            sheet.message(`El texto es demasiado largo para publicarlo de una vez: ocupa ${body.length.toLocaleString('es-ES')} caracteres y el máximo son ${LONGEST.toLocaleString('es-ES')}. Divídelo en dos.`);
            return;
        }
        const title = titleOf(KINDS[text.kind], text.fields).replace(/\s+/g, ' ').trim();
        const issue = text.issue
            ? await site.send('PATCH', `/issues/${text.issue}`, { title, body, state: 'open' })
            : await site.send('POST', '/issues', { title, body });
        text.issue = issue.number;
        const link = text.result?.link ?? text.sent?.link ?? postOf(text)?.url;
        text.sent = { action, at: issue.updated_at, changed, ...(again && { again }), ...(link && { link }), ...(!drafts && isWhole && { fields }) };
        delete text.result;
        setProgress(text, { step: 1 });
        desk.put(text);
        desk.save(text.id);
        watch(text.id);
        if (sheet.text?.id === text.id) sheet.drawMessage();
    } catch (error) {
        sheet.message(error.status ? `No se ha podido publicar. Tu texto está guardado. Inténtalo más tarde. ${SUPPORT}` : 'No hay conexión. Tu texto está guardado en este dispositivo. Publícalo cuando vuelva.');
    } finally {
        sending.delete(text.id);
        if (progressOf(text)?.step === 0) setProgress(text, before);
        if (sheet.text) sheet.drawActions();
    }
}

const watching = new Set();
async function watch(id) {
    if (watching.has(id)) return;
    watching.add(id);
    while (await isPending(id)) await new Promise(done => setTimeout(done, Number(lookEvery) * (lifeOf(desk.entries.get(id).text) === 'slow' ? 6 : 1)));
    watching.delete(id);
}

// What the site says now: the `result`, or else how far it has got. A change counts as published when this page has seen it on
// the web.
async function outcome(text) {
    const found = answer(await site.read(`/issues/${text.issue}/comments?per_page=100&since=${encodeURIComponent(text.sent.at)}`), location.origin);
    if (!found) return { step: 1 };
    const { state, link, words, at, isUploading } = found;
    if (state === 'recibido') return { step: isUploading ? 2 : 1 };
    const result = { state, link, words };
    if (!['publicado', 'retirado'].includes(state) || await isOnWeb(text, found)) return { result };
    if (Date.now() - Date.parse(text.sent.at) > SLOW) return { result: { ...result, savedAt: found.savedAt, isUnseen: true } };
    return { step: 2, link, isLate: Date.now() - Date.parse(at) > Number(page.dataset.seenWithin) };
}

// Asks once how the publication goes. False when there is nothing more to wait for.
async function isPending(id) {
    const text = desk.entries.get(id)?.text;
    if (!text?.sent || text.result) return false;
    const { sent } = text;
    const { result, ...now } = await outcome(text).catch(() => progressOf(text) ?? {});
    // Meanwhile he may have sent it again, or another device may have brought another version.
    if (desk.entries.get(id)?.text !== text || text.sent !== sent) return desk.entries.has(id);
    if (sending.has(id)) return true;
    if (!result) {
        setProgress(text, now);
        if (sheet.text?.id === id) {
            sheet.drawActions();
            sheet.drawMessage();
        } else list.drawWords(text);
        return true;
    }
    const { state } = result;
    if (state === 'borrado') {
        await desk.remove(id);
        if (sheet.text?.id === id) location.hash = '';
        notice('El borrador se ha borrado.');
        drawList();
        return false;
    }
    text.result = result;
    text.stored = ['guardado', 'retirado'].includes(state) || (text.stored && state !== 'publicado');
    if (!drafts && ['guardado', 'retirado'].includes(state)) Object.assign(text, { live: false, base: sent.fields });
    if (state === 'publicado') text.live = true;
    if (state === 'retirado') text.live = false;
    desk.put(text);
    tell(text);
    return false;
}

// The web was too late the last time he was here, and it has had time since.
async function lookAgain(id) {
    const { text } = desk.entries.get(id);
    const { result } = text;
    if (!await isOnWeb(text, result) || desk.entries.get(id)?.text !== text || text.result !== result) return;
    const { state, link, words } = result;
    text.result = { state, link, words };
    desk.put(text);
    if (sheet.text?.id !== id) return;
    sheet.drawActions();
    sheet.drawMessage();
}

// Says how it ended wherever he is: on the sheet, in the list or in another tab.
let news = '';
let tabName = '';
function tell(text) {
    const words = describe(text, 'list');
    if (sheet.text?.id === text.id) {
        sheet.drawActions();
        sheet.drawMessage();
        sheet.focusEnd();
    } else if (['', news].includes(find('.desk-notice').textContent)) {
        news = `${titleOf(KINDS[text.kind], text.fields)}: ${words}`;
        find('.desk-notice').textContent = news;
    }
    if (!document.hidden) return;
    tabName ||= document.title;
    document.title = words;
}

find('.desk-publish').addEventListener('click', () => send('publish'));
find('.desk-store').addEventListener('click', () => send('draft'));
sheet.twice(find('.desk-withdraw'), 'Sí, quitar de la web', () => send('withdraw'));
sheet.twice(find('.desk-discard'), 'Sí, borrar', async () => {
    const { text } = sheet;
    const { id, stored, issue } = text;
    if (!drafts && stored) {
        await send('delete');
        return;
    }
    try {
        // The site has its file, out of sight, and its photos. Another version of the text may need them. If it is on the web
        // after all, the publisher leaves it there.
        const isOnly = !Array.from(desk.entries.values()).some(entry => entry.text.id !== id && isSame(entry.text, text));
        if (stored && issue && isOnly) await site.send('PATCH', `/issues/${issue}`, { body: deletionBody(text, new Date().toISOString()), state: 'open' });
        await desk.remove(id);
        sheet.close();
        location.hash = '';
    } catch {
        sheet.message('No se ha podido borrar. Inténtalo de nuevo en un momento.');
        sheet.drawActions();
    }
});

document.addEventListener('keydown', event => {
    if (!sheet.text || event.key !== 's' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    desk.save(sheet.text.id);
});
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        hiddenAt = Date.now();
        if (sheet.text) desk.save(sheet.text.id);
        return;
    }
    const hasNews = Boolean(tabName);
    if (hasNews) document.title = tabName;
    tabName = '';
    if (sheet.text) catchUp(sheet.text.id);
    else if (!hasNews && Date.now() - hiddenAt > STALE) location.reload();
});
window.addEventListener('beforeunload', event => { if (photos.busy()) event.preventDefault(); });
window.addEventListener('hashchange', route);

const problem = await desk.load();
isLoaded = true;
notice(!problem ? '' : problem.status ? `Lo que escribas solo se guardará en este dispositivo. ${SUPPORT}` : 'No hay conexión. Solo ves lo guardado en este dispositivo.');
for (const [id, { text }] of desk.entries) {
    // The list has the post as he wrote it: the draft is no longer needed.
    if (isAsPublished(text) && text.result && isListed(text)) desk.remove(id).then(drawList, () => {});
    else if (text.result?.isUnseen) lookAgain(id);
    else watch(id);
}
// The text he asks for first: its photos go before the covers of the list.
const opening = route();
drawList();
await opening;
