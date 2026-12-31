// The author's page: his texts, the sheet where he writes, and what happens to a text he publishes.
import { openDesk } from './desk.js';
import { createEditor } from './editor.js';
import { connect } from './github.js';
import { photosIn } from './markdown.js';
import { openPhotos } from './photos.js';
import { answer, issueBody, missing, readForm, readPost, withdrawalBody } from './texts.js';

const KINDS = {
    articulos: ['nuevo-articulo', 'Artículo'],
    trabajos: ['nuevo-trabajo', 'Trabajo'],
    investigacion: ['nueva-investigacion', 'Investigación'],
    publicaciones: ['nueva-publicacion', 'Publicación'],
};
const SLOW = 15 * 60 * 1000;
// GitHub takes 65,536 characters in an issue.
const LONGEST = 65000;
// A list left open for longer than this may miss what another device did.
const STALE = 10 * 60 * 1000;
// His words for what GitHub's forms call otherwise.
const LABELS = {
    original_title: 'Título original, si está en otro idioma',
    coauthors: 'Coautores',
    link_url: 'Enlace al trabajo',
    source: 'Medio',
    url: 'Enlace a la publicación',
};
const NAMES = { title: 'el título', description: 'el resumen', location: 'el lugar', year: 'el año', source: 'el medio', url: 'el enlace' };
const CARDS = { 'nueva-investigacion': 'Investigación', 'nueva-publicacion': 'Publicación en otro medio' };

const page = document.querySelector('.desk');
const find = selector => page.querySelector(selector);
const all = selector => Array.from(page.querySelectorAll(selector));
const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
};

const { api, site: siteName, siteKey, drafts: draftsName, draftsKey, lookEvery, saveAfter, saveEvery, built } = page.dataset;
const site = connect({ api, repository: siteName, key: siteKey });
const drafts = connect({ api, repository: draftsName, key: draftsKey });
const forms = Object.fromEntries(Object.entries(JSON.parse(document.getElementById('desk-forms').textContent)).map(([kind, body]) => [kind, readForm(body)]));
const kindName = kind => Object.values(KINDS).find(([id]) => id === kind)[1];
const posts = new Map(all('.desk-web li').map(row => {
    const { file, issue } = row.dataset;
    return [file.replace('/', '-').replace(/\.md$/, ''), { file, issue: Number(issue) || undefined, row, url: row.querySelector('a:last-child').href }];
}));

const desk = openDesk({
    drafts,
    saveAfter: Number(saveAfter),
    saveEvery: Number(saveEvery),
    onChange(id) {
        if (!open) drawDesk();
        else if (open.id === id) drawSaved();
    },
    onCopied(id, copy) {
        if (open?.id === id) {
            open = copy;
            history.replaceState(null, '', `#${copy.id}`);
            drawActions();
        }
        watch(id);
        watch(copy.id);
        notice('Este borrador también se ha editado en otro dispositivo. Se han guardado las dos versiones.');
    },
});
const photos = openPhotos({ drafts, repository: draftsName, inOrder: desk.inOrder, onChange: () => editor.photoChanged() });
const editor = createEditor(find('.desk-body'), {
    photos,
    onChange() {
        change('content', editor.markdown());
        drawCover();
    },
    onSelect: () => drawTools(),
    onPhotosLeftOut: () => message('Las fotos no se copian al pegar. Añádelas con el botón Foto.'),
});

// The text on the sheet, or null when the list is on screen.
let open = null;

// The list

function notice(words) {
    find('.desk-notice').textContent = words;
    if (open) message(words);
}

// On the site: what the last answer said, or else what the list of the page says.
const isLive = text => text.live ?? Boolean(text.file || Array.from(posts.values()).some(({ issue }) => issue && issue === text.issue));
// After a while without an answer he can publish again: the answer may be lost.
const isSent = text => Boolean(text.sent && !text.result);
const isSlow = text => isSent(text) && Date.now() - new Date(text.sent.at) > SLOW;
const isWaiting = text => isSent(text) && !isSlow(text);
// This copy of the page was made after the text was sent, and has it in the list.
const isListed = text => built >= text.sent.at && Array.from(posts.values()).some(({ issue }) => issue === text.issue);
const isUntouched = text => text.result?.state === 'publicado' && text.changed === text.sent.changed;

function describe(text) {
    if (isSlow(text)) return 'Está tardando más de lo habitual.';
    if (isWaiting(text)) return text.sent.action === 'withdraw' ? 'Quitando de la web…' : 'Publicando…';
    if (text.result?.state === 'error') return `No se ha publicado. ${text.result.words}`;
    if (text.result?.state === 'fallo') return 'No se ha publicado por un error de la web. Tu texto está guardado. Avisa a Chema.';
    if (text.result?.state === 'retirado') return 'Ya no está en la web.';
    if (isUntouched(text)) return 'Publicado.';
    return isLive(text) ? 'Con cambios sin publicar.' : 'Sin publicar.';
}

// The cover first: his own choice, or the first photo of the text.
const photosOf = ({ fields }) => [fields.image, ...photosIn(fields.content ?? '')].filter(Boolean);
const when = date => new Date(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

function drawDesk() {
    const texts = Array.from(desk.entries.values(), ({ text }) => text).sort((a, b) => b.changed.localeCompare(a.changed));
    find('.desk-open').replaceChildren(...texts.map(text => {
        const row = element('li');
        if (isWaiting(text)) row.dataset.state = 'waiting';
        else if (['error', 'fallo'].includes(text.result?.state)) row.dataset.state = 'failed';
        const words = element('div', 'desk-row');
        const link = element('a', '', `${text.fields.title || 'Sin título'}${text.copy ? ' (otra versión)' : ''}`);
        link.href = `#${text.id}`;
        const title = element('h3');
        title.append(link);
        words.append(title, element('p', '', `${kindName(text.kind)} · ${describe(text)} ${isWaiting(text) ? '' : `Editado el ${when(text.changed)}.`}`));
        const [cover] = photosOf(text);
        if (cover) {
            const image = element('img');
            image.alt = '';
            photos.url(cover).then(url => { if (url) image.src = url; else image.remove(); });
            row.append(image);
        }
        row.append(words);
        if (text.result?.link) {
            const view = element('a', '', 'Ver');
            view.href = fresh(text.result.link);
            row.append(view);
        }
        const go = element('a', '', 'Continuar');
        go.href = link.href;
        go.setAttribute('aria-hidden', 'true');
        go.tabIndex = -1;
        row.append(go);
        return row;
    }));
    find('.desk-empty').hidden = texts.length > 0;
    posts.forEach(post => { post.row.hidden = workingCopy(post)?.result?.state === 'retirado'; });
}

// Browsers keep a page for ten minutes, so a corrected one would look the same.
const fresh = url => `${url}?v=${Date.now().toString(36)}`;
const workingCopy = ({ file, issue }) => Array.from(desk.entries.values(), ({ text }) => text).find(text => (file && text.file === file) || (issue && text.issue === issue));

const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
find('#desk-find').addEventListener('input', ({ target }) => {
    const words = plain(target.value).split(/\s+/).filter(Boolean);
    let found = 0;
    all('.desk-web details').forEach((group, index) => {
        const rows = Array.from(group.querySelectorAll('li'));
        for (const row of rows) row.classList.toggle('is-out', !words.every(word => plain(row.querySelector('h3').textContent).includes(word)));
        const here = rows.filter(row => !row.classList.contains('is-out')).length;
        found += here;
        group.hidden = Boolean(words.length) && !here;
        group.open = words.length ? here > 0 : index === 0;
    });
    find('.desk-found').textContent = !words.length ? '' : found ? `${found} ${found === 1 ? 'resultado' : 'resultados'}` : 'Sin resultados';
});
find('.desk-web').addEventListener('click', ({ target }) => {
    const link = target.closest('li a:last-child');
    if (link) link.href = fresh(link.href.replace(/\?.*/, ''));
});

// The sheet

const fieldControls = () => all('[data-field]');

// Older Safari does not grow a field with its text.
function fit(field) {
    if (field.tagName !== 'TEXTAREA' || CSS.supports('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
}

function change(id, value) {
    if (!open || open.fields[id] === value) return;
    open.fields[id] = value;
    open.changed = new Date().toISOString();
    desk.put(open);
    drawFacts();
    drawActions();
}

function control({ id, label, placeholder, required }) {
    const box = element('label', 'desk-field');
    const input = element('input');
    input.dataset.field = id;
    input.type = /url$/.test(id) ? 'url' : 'text';
    input.placeholder = placeholder ?? '';
    box.append(element('span', '', `${LABELS[id] ?? label}${required ? '' : ' (opcional)'}`), input);
    return box;
}

const nameOf = ({ id, label }) => NAMES[id] ?? (label === 'Categoría' ? 'la categoría' : `el ${label.toLowerCase()}`);

function drawFacts() {
    const { date } = open.fields;
    find('.desk-fact-date b').textContent = date
        ? new Date(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        : '';
}

function drawSaved() {
    const { state } = desk.entries.get(open.id) ?? {};
    find('.desk-saved').dataset.state = state ?? '';
    find('.desk-saved').textContent = { saved: 'Guardado', waiting: 'Guardando…', offline: 'Sin conexión. Guardado en este dispositivo.', refused: 'Solo se ha guardado en este dispositivo. Avisa a Chema.' }[state] ?? '';
}

function drawTools() {
    const active = editor.active();
    for (const button of all('[data-run]')) if (button.dataset.run in active) button.setAttribute('aria-pressed', String(active[button.dataset.run]));
}

// The cover as it will be published: his own choice, or the first photo of the text.
let shownCover;
async function drawCover() {
    const chosen = open.fields.image;
    const image = chosen || (open.fields.content && editor.photosIn()[0]) || '';
    find('.desk-uncover').hidden = !chosen;
    find('.desk-cover .desk-pick span').textContent = chosen ? 'Cambiar portada' : image ? 'Elegir otra portada' : 'Añadir foto de portada';
    find('.desk-cover-note').textContent = chosen ? '' : image ? 'La portada es la primera foto del texto.' : 'Si no añades una, se usará la primera foto del texto.';
    if (image === shownCover) return;
    shownCover = image;
    const url = image ? await photos.url(image) : '';
    // He may have chosen another one while this one was loading.
    if (image !== shownCover) return;
    const hero = find('.desk-cover .article-hero');
    const photo = element('img');
    photo.alt = '';
    photo.src = url;
    hero.replaceChildren(...(url ? [photo] : []));
    hero.hidden = !url;
}

// Texts on their way to GitHub, by their id.
const sending = new Map();

function drawActions() {
    const waiting = isWaiting(open) || sending.has(open.id);
    const publish = find('.desk-publish');
    publish.disabled = waiting || isUntouched(open);
    publish.textContent = waiting ? (open.sent?.action === 'withdraw' && !sending.has(open.id) ? 'Quitando…' : 'Publicando…') : isUntouched(open) ? 'Publicado' : 'Publicar';
    if (publish.textContent === 'Publicar' && isLive(open)) publish.append(element('span', '', '\u00a0cambios'));
    find('.desk-withdraw').hidden = !isLive(open) || waiting;
    const discard = find('.desk-discard');
    discard.hidden = !desk.entries.has(open.id) || waiting;
    discard.textContent = isLive(open) ? 'Descartar cambios' : 'Borrar borrador';
    const link = open.result?.link ?? Array.from(posts.values()).find(post => post.file === open.file)?.url;
    find('.desk-live').hidden = !link || !isLive(open);
    if (link) find('.desk-live').href = fresh(link);
    all('.desk-end button').forEach(button => delete button.dataset.sure);
}

function message(words, { link, tone = '' } = {}) {
    const box = find('.desk-message');
    box.replaceChildren(...(words ? [element('p', '', words)] : []));
    box.dataset.tone = tone;
    if (link) {
        const view = element('a', 'btn btn-primary', 'Ver en la web');
        view.href = fresh(link);
        const back = element('a', '', 'Volver');
        back.href = '#';
        box.append(view, back);
    }
    box.hidden = !words;
}

function drawMessage() {
    if (isSlow(open)) message('Está tardando más de lo habitual. Tu texto está guardado: espera un poco o vuelve a intentarlo.');
    else if (isWaiting(open)) message(`${open.sent.action === 'withdraw' ? 'Quitando de la web' : 'Publicando'}. Tarda unos 2 minutos. Puedes cerrar la página.`, { tone: 'wait' });
    else if (open.result?.state === 'publicado' && isUntouched(open)) message('Publicado. Ya se puede ver en la web.', { link: open.result.link, tone: 'done' });
    else if (open.result?.state === 'retirado') message('Ya no está en la web. El texto sigue en tus borradores y puedes volver a publicarlo.');
    else if (open.result && open.result.state !== 'publicado') message(describe(open));
    else if (open.copy) message('Es otra versión del mismo texto, editada a la vez en otro dispositivo. Quédate con una y borra la otra.');
    else message('');
}

function preview(on) {
    page.classList.toggle('is-preview', on);
    editor.setEditable(!on);
    for (const field of all('.desk-sheet [data-field]')) field.readOnly = on;
    find('.desk-preview').setAttribute('aria-pressed', String(on));
    find('.desk-preview').textContent = on ? 'Seguir editando' : 'Vista previa';
}

function showSheet(text) {
    open = text;
    const form = forms[text.kind];
    const holds = id => form.fields.some(field => field.id === id);
    // Title, summary, category, date, place and year are written where the reader will see them.
    // A card has no line for place and year: its year is one more field.
    const onSheet = all('.desk-sheet [data-field]').filter(field => !field.closest('.desk-fields')).map(field => field.dataset.field)
        .filter(id => holds('location') || id !== 'year');
    for (const fact of all('.desk-fact')) fact.hidden = !form.fields.some(({ id }) => id === fact.querySelector('[data-field]').dataset.field && onSheet.includes(id));
    find('.desk-place').hidden = !holds('location');
    const category = form.fields.find(({ id }) => id === 'category');
    if (category) find('select[data-field="category"]').replaceChildren(new Option(`Selecciona ${nameOf(category)}`, ''), ...category.options.map(option => new Option(option)));
    find('.desk-fields').replaceChildren(...form.fields.filter(({ id }) => !['image', 'content', ...onSheet].includes(id)).map(control));
    for (const field of fieldControls()) {
        field.value = text.fields[field.dataset.field] ?? '';
        field.removeAttribute('aria-invalid');
    }
    find('.desk-sheet').classList.toggle('is-card', !holds('content'));
    find('.desk-card-name').textContent = CARDS[text.kind] ?? '';
    find('.desk-cover').hidden = !holds('image');
    find('.desk-writing').hidden = !holds('content');
    if (holds('content')) editor.load(text.fields.content);
    find('.desk-home').hidden = true;
    find('.desk-text').hidden = false;
    find('.desk-link').hidden = true;
    document.documentElement.classList.add('is-writing');
    shownCover = undefined;
    preview(false);
    fieldControls().forEach(fit);
    drawFacts();
    drawCover();
    drawSaved();
    drawActions();
    drawMessage();
    document.title = `${text.fields.title || kindName(text.kind)} | Escribir`;
    scrollTo(0, 0);
}

function showHome() {
    if (open) desk.save(open.id);
    open = null;
    find('.desk-home').hidden = false;
    find('.desk-text').hidden = true;
    document.documentElement.classList.remove('is-writing');
    document.title = 'Escribir';
    drawDesk();
}

async function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id === open?.id) return;
    const post = posts.get(id);
    const known = sending.get(id) ?? desk.entries.get(id)?.text ?? (post && workingCopy(post));
    if (forms[id]) {
        const text = { id: `nuevo-${Date.now().toString(36)}`, kind: id, fields: Object.fromEntries(forms[id].fields.map(field => [field.id, ''])), changed: '' };
        history.replaceState(null, '', `#${text.id}`);
        showSheet(text);
        find('.desk-title').focus();
    } else if (known) {
        showSheet(known);
        catchUp(known.id);
    } else if (post) {
        const [kind] = KINDS[post.file.split('/')[0]];
        // He may have opened another text in the meantime.
        const isWanted = () => decodeURIComponent(location.hash.slice(1)) === id;
        notice('Cargando…');
        try {
            const markdown = await (await site.file(`content/${post.file}`)).text();
            if (!isWanted()) return;
            find('.desk-notice').textContent = '';
            showSheet({ id, kind, file: post.file, issue: post.issue, fields: readPost(forms[kind], markdown), changed: '' });
        } catch {
            if (!isWanted()) return;
            history.replaceState(null, '', location.pathname);
            notice('No se ha podido abrir el texto. Inténtalo de nuevo en un momento.');
        }
    } else {
        history.replaceState(null, '', location.pathname);
        showHome();
    }
}

// Brings in what another device did with the open text.
async function catchUp(id) {
    const news = await desk.refresh(id);
    if (open?.id === id && news === 'changed') {
        showSheet(desk.entries.get(id).text);
        watch(id);
    } else if (open?.id === id && news === 'gone') {
        open = null;
        location.hash = '';
        notice('Ese borrador se ha publicado o se ha borrado en otro dispositivo. Recarga la página para ver la lista al día.');
    }
    return news;
}

find('.desk-text').addEventListener('input', ({ target }) => {
    const id = target.dataset.field;
    if (!id) return;
    fit(target);
    target.removeAttribute('aria-invalid');
    if (find('.desk-message').dataset.tone === 'missing' && !all('[aria-invalid]').length) message('');
    change(id, target.value);
});
// The date is read as words, so its own control lies under them, unseen.
find('.desk-fact-date').addEventListener('click', ({ currentTarget }) => {
    try { currentTarget.querySelector('input').showPicker(); } catch { /* The browser opens it its own way. */ }
});
for (const field of all('.desk-title, .desk-excerpt')) {
    field.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (field.matches('.desk-title')) find('.desk-excerpt').focus();
        else if (!find('.desk-writing').hidden) editor.focus();
    });
}

const tools = find('.desk-tools');
// A press must not take the cursor out of the text.
tools.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });
tools.addEventListener('click', ({ target }) => {
    const run = target.closest('button')?.dataset.run;
    if (!run) return;
    if (run !== 'link') return editor.run(run);
    const form = find('.desk-link');
    form.hidden = !form.hidden;
    target.closest('button').setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) {
        form.elements[0].value = editor.link();
        form.elements[0].focus();
    }
});
find('.desk-link').addEventListener('submit', event => {
    event.preventDefault();
    const address = event.target.elements[0].value.trim();
    editor.setLink(address);
    event.target.hidden = true;
});
find('.desk-link button[type="button"]').addEventListener('click', () => {
    editor.setLink('');
    find('.desk-link').hidden = true;
});

const UNREAD = 'No se puede leer esta foto. Guárdala como JPG e inténtalo de nuevo.';
tools.querySelector('input[type="file"]').addEventListener('change', async ({ target }) => {
    const files = Array.from(target.files);
    target.value = '';
    if (await editor.addPhotos(files)) message(UNREAD);
});
find('.desk-cover input').addEventListener('change', async ({ target }) => {
    const [file] = target.files;
    target.value = '';
    if (!file) return;
    try {
        change('image', await photos.add(file));
        drawCover();
    } catch {
        message(UNREAD);
    }
});
find('.desk-uncover').addEventListener('click', () => {
    change('image', '');
    drawCover();
});
find('.desk-preview').addEventListener('click', () => preview(!page.classList.contains('is-preview')));

// A file dropped outside the text would replace the page.
document.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
document.addEventListener('drop', async event => {
    if (event.defaultPrevented || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files).filter(file => file.type.startsWith('image/'));
    if (open && files.length && 'content' in open.fields && await editor.addPhotos(files)) message(UNREAD);
});

// Publishing

// False when another device has a different version: he must see it first.
async function isLatest(id) {
    if (!desk.entries.has(id)) return true;
    if (await desk.save(id) === 'copied') return false;
    const news = await catchUp(id);
    if (news === 'changed') message('Este borrador se ha editado en otro dispositivo. Revísalo y vuelve a publicar.');
    return news === 'same';
}

async function send(action) {
    const text = open;
    if (sending.has(text.id)) return;
    const form = forms[text.kind];
    const left = action === 'publish' ? missing(form, text.fields) : [];
    if (left.length) {
        message(`Para publicar falta ${new Intl.ListFormat('es').format(left.map(nameOf))}.`, { tone: 'missing' });
        preview(false);
        for (const { id } of left) find(`[data-field="${id}"]`).setAttribute('aria-invalid', 'true');
        find(`[data-field="${left[0].id}"]`).focus();
        return;
    }
    sending.set(text.id, text);
    message('Enviando…');
    drawActions();
    try {
        if (!(await isLatest(text.id))) return;
        // He may add another photo while these go up.
        for (let sent = null; String(sent) !== String(photosOf(text));) {
            sent = photosOf(text);
            if (!(await photos.settled(sent))) {
                message('Hay una foto sin subir. Súbela de nuevo o quítala, y vuelve a publicar.');
                return;
            }
        }
        const moment = new Date().toISOString();
        // What he types from here on is not in what is sent.
        const changed = text.changed || moment;
        const fields = { ...text.fields, image: photosOf(text)[0] ?? '' };
        const body = action === 'withdraw' ? withdrawalBody(text.file, moment) : issueBody(form, { fields, file: text.file }, moment);
        if (body.length > LONGEST) {
            message(`El texto es demasiado largo para publicarlo de una vez: ocupa ${body.length.toLocaleString('es-ES')} caracteres y el máximo son ${LONGEST.toLocaleString('es-ES')}. Divídelo en dos.`);
            return;
        }
        const title = text.fields.title.replace(/\s+/g, ' ').trim();
        const issue = text.issue
            ? await site.send('PATCH', `/issues/${text.issue}`, { title, body, state: 'open' })
            : await site.send('POST', '/issues', { title, body, labels: [text.kind] });
        text.changed ||= moment;
        text.issue = issue.number;
        text.sent = { action, at: issue.updated_at, changed };
        delete text.result;
        desk.put(text);
        desk.save(text.id);
        watch(text.id);
        if (open?.id === text.id) drawMessage();
    } catch (error) {
        message(error.status ? 'No se ha podido publicar. Tu texto está guardado. Inténtalo más tarde y, si sigue igual, avisa a Chema.' : 'No hay conexión. Tu texto está guardado en este dispositivo. Publícalo cuando vuelva.');
    } finally {
        sending.delete(text.id);
        if (open) drawActions();
    }
}

const watching = new Set();
async function watch(id) {
    if (watching.has(id)) return;
    watching.add(id);
    while (await isPending(id)) await new Promise(done => setTimeout(done, Number(lookEvery) * (isSlow(desk.entries.get(id).text) ? 6 : 1)));
    watching.delete(id);
}

// Asks once how the publication goes. False when there is nothing more to wait for.
async function isPending(id) {
    const text = desk.entries.get(id)?.text;
    if (!text || !isSent(text)) return false;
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
    if (open?.id === id) {
        drawActions();
        drawMessage();
    }
    return isSent(text) && desk.entries.has(id);
}

// Two presses for what cannot be taken back. A double click is one.
function twice(button, words, act) {
    button.addEventListener('click', () => {
        const asked = Number(button.dataset.sure);
        if (asked) return Date.now() - asked > 700 && act();
        button.dataset.sure = Date.now();
        button.textContent = words;
        setTimeout(() => { if (open) drawActions(); }, 5000);
    });
}

find('.desk-publish').addEventListener('click', () => send('publish'));
twice(find('.desk-withdraw'), 'Sí, quitar de la web', () => send('withdraw'));
twice(find('.desk-discard'), 'Sí, borrar', async () => {
    const { id } = open;
    try {
        await desk.remove(id);
        open = null;
        location.hash = '';
    } catch {
        message('No se ha podido borrar. Inténtalo de nuevo en un momento.');
        drawActions();
    }
});

document.addEventListener('keydown', event => {
    if (!open || event.key !== 's' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    desk.save(open.id);
});
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        hiddenAt = Date.now();
        if (open) desk.save(open.id);
    } else if (open) catchUp(open.id);
    else if (Date.now() - hiddenAt > STALE) location.reload();
});
window.addEventListener('beforeunload', event => { if (photos.busy()) event.preventDefault(); });
window.addEventListener('hashchange', route);

notice('Cargando…');
const problem = await desk.load();
notice(!problem ? '' : problem.status ? 'Lo que escribas solo se guardará en este dispositivo. Avisa a Chema.' : 'No hay conexión. Solo ves lo guardado en este dispositivo.');
for (const [id, { text }] of desk.entries) {
    // The page is newer than the publication: its list already has the post.
    if (isUntouched(text) && isListed(text)) desk.remove(id).then(drawDesk, () => {});
    else watch(id);
}
drawDesk();
await route();
