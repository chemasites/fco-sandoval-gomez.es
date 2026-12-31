// The author's page: which text is open, and what happens to a text he publishes.
import { openDesk } from './desk.js';
import { find, page } from './dom.js';
import { connect } from './github.js';
import { openList } from './list.js';
import { openPhotos } from './photos.js';
import { openSheet } from './sheet.js';
import { lifeOf, postOf, posts } from './states.js';
import { answer, issueBody, kindOf, missing, photosOf, readForm, readPost, withdrawalBody } from './texts.js';

// GitHub takes 65,536 characters in an issue.
const LONGEST = 65000;
// A list left open for longer than this may miss what another device did.
const STALE = 10 * 60 * 1000;

const { api, site: siteName, siteKey, drafts: draftsName, draftsKey, lookEvery, saveAfter, saveEvery, built } = page.dataset;
const site = connect({ api, repository: siteName, key: siteKey });
const drafts = connect({ api, repository: draftsName, key: draftsKey });
const forms = Object.fromEntries(Object.entries(JSON.parse(document.getElementById('desk-forms').textContent)).map(([kind, body]) => [kind, readForm(body)]));

// Texts on their way to GitHub, by their id.
const sending = new Map();

const desk = openDesk({
    drafts,
    saveAfter: Number(saveAfter),
    saveEvery: Number(saveEvery),
    onChange(id) {
        drawList();
        if (sheet.text?.id === id) sheet.drawSaved();
    },
    onCopied(id, copy) {
        if (sheet.text?.id === id) {
            history.replaceState(null, '', `#${copy.id}`);
            sheet.rename(copy);
        }
        watch(id);
        watch(copy.id);
        notice('Este borrador también se ha editado en otro dispositivo. Se han guardado las dos versiones.');
    },
});
const photos = openPhotos({ drafts, onChange: () => sheet.photoChanged() });
const list = openList({ desk, photos });
const sheet = openSheet({ desk, photos, forms, isSending: id => sending.has(id) });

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

async function route() {
    const id = wanted();
    if (id === sheet.text?.id) return;
    const post = posts.get(id);
    const known = sending.get(id) ?? desk.entries.get(id)?.text ?? (post && list.workingCopy(post));
    if (forms[id]) {
        const text = { id: `nuevo-${Date.now().toString(36)}`, kind: id, fields: Object.fromEntries(forms[id].map(field => [field.id, ''])), changed: '' };
        history.replaceState(null, '', `#${text.id}`);
        sheet.show(text);
        find('.desk-title').focus();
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
    const kind = kindOf(file);
    notice('Cargando…');
    try {
        const markdown = await (await site.file(`content/${file}`)).text();
        // He may have opened another text in the meantime.
        if (wanted() !== id) return;
        notice('');
        sheet.show({ id, kind, file, issue, fields: readPost(forms[kind], markdown), changed: '' });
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
    const form = forms[text.kind];
    const left = action === 'publish' ? missing(form, text.fields) : [];
    if (left.length) {
        sheet.askFor(left);
        return;
    }
    sending.set(text.id, text);
    sheet.message('Enviando…');
    sheet.drawActions();
    try {
        if (!(await isLatest(text.id))) return;
        if (!(await photos.settled(() => photosOf(text)))) {
            sheet.message('Hay una foto sin subir. Súbela de nuevo o quítala, y vuelve a publicar.');
            return;
        }
        const moment = new Date().toISOString();
        text.changed ||= moment;
        // What he types from here on is not in what is sent.
        const { changed } = text;
        const fields = { ...text.fields, image: photosOf(text)[0] ?? '' };
        const body = action === 'withdraw' ? withdrawalBody(text.file, moment) : issueBody(form, { fields, file: text.file }, moment);
        if (body.length > LONGEST) {
            sheet.message(`El texto es demasiado largo para publicarlo de una vez: ocupa ${body.length.toLocaleString('es-ES')} caracteres y el máximo son ${LONGEST.toLocaleString('es-ES')}. Divídelo en dos.`);
            return;
        }
        const title = text.fields.title.replace(/\s+/g, ' ').trim();
        const issue = text.issue
            ? await site.send('PATCH', `/issues/${text.issue}`, { title, body, state: 'open' })
            : await site.send('POST', '/issues', { title, body, labels: [text.kind] });
        text.issue = issue.number;
        text.sent = { action, at: issue.updated_at, changed };
        delete text.result;
        desk.put(text);
        desk.save(text.id);
        watch(text.id);
        if (sheet.text?.id === text.id) sheet.drawMessage();
    } catch (error) {
        sheet.message(error.status ? 'No se ha podido publicar. Tu texto está guardado. Inténtalo más tarde y, si sigue igual, avisa a Chema.' : 'No hay conexión. Tu texto está guardado en este dispositivo. Publícalo cuando vuelva.');
    } finally {
        sending.delete(text.id);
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

// Asks once how the publication goes. False when there is nothing more to wait for.
async function isPending(id) {
    const text = desk.entries.get(id)?.text;
    if (!text?.sent || text.result) return false;
    try {
        const found = answer(await site.read(`/issues/${text.issue}/comments?per_page=100&since=${encodeURIComponent(text.sent.at)}`), location.origin);
        if (found && found.state !== 'recibido') {
            text.result = found;
            if (found.state === 'publicado') text.live = true;
            if (found.state === 'retirado') text.live = false;
            desk.put(text);
            // The browser would go on showing the old list.
            fetch(location.pathname, { cache: 'reload' }).catch(() => {});
        }
    } catch { /* Asks again below. */ }
    if (sheet.text?.id === id) {
        sheet.drawActions();
        sheet.drawMessage();
    }
    return !text.result && desk.entries.has(id);
}

find('.desk-publish').addEventListener('click', () => send('publish'));
sheet.twice(find('.desk-withdraw'), 'Sí, quitar de la web', () => send('withdraw'));
sheet.twice(find('.desk-discard'), 'Sí, borrar', async () => {
    const { id } = sheet.text;
    try {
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
    } else if (sheet.text) catchUp(sheet.text.id);
    else if (Date.now() - hiddenAt > STALE) location.reload();
});
window.addEventListener('beforeunload', event => { if (photos.busy()) event.preventDefault(); });
window.addEventListener('hashchange', route);

notice('Cargando…');
const problem = await desk.load();
notice(!problem ? '' : problem.status ? 'Lo que escribas solo se guardará en este dispositivo. Avisa a Chema.' : 'No hay conexión. Solo ves lo guardado en este dispositivo.');
for (const [id, { text }] of desk.entries) {
    // This page was made after the text was sent, and its list has the post: the draft is no longer needed.
    if (lifeOf(text) === 'published' && built >= text.sent.at && postOf(text)?.issue === text.issue) desk.remove(id).then(drawList, () => {});
    else watch(id);
}
// The text he asks for first: its photos go before the covers of the list.
const opening = route();
drawList();
await opening;
