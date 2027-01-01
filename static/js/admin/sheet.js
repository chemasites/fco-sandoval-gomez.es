// The text on the sheet: its fields, its cover, its buttons, and what the page tells him about it.
import { all, checkMark, element, find, fresh, page, pictures } from './dom.js';
import { createEditor } from './editor.js';
import { KINDS, SUPPORT } from './kinds.js';
import './pickers.js';
import { progressOf, stepsOf } from './progress.js';
import { fullAddress, missing, titleOf } from './texts.js';
import { STATES, describe, isLeaving, isLive, isWaiting, lifeOf, postOf } from './states.js';

const nameOf = ({ called, label }) => called ?? `el ${label.toLowerCase()}`;
const PICKERS = { choice: 'desk-choice', date: 'desk-date', time: 'desk-time' };
const askedIn = field => ({ choice: `Selecciona ${nameOf(field)}`, date: 'Elige el día', time: 'Elige la hora' })[field.type];
// He writes 12,50 and the file says 12.50.
const shown = (type, value) => (type === 'number' ? value.replace('.', ',') : value);
const written = ({ dataset, value }) => (dataset.type === 'number' ? value.trim().replace(',', '.') : value);

function control(field) {
    const { id, label, type, placeholder, required, note } = field;
    const picker = PICKERS[type];
    const box = element(picker ? 'div' : 'label');
    const input = element(picker ?? 'input');
    input.dataset.field = id;
    input.dataset.type = type;
    if (picker) input.setup({ ...field, empty: askedIn(field) });
    else {
        input.type = type === 'url' ? 'url' : 'text';
        if (type === 'number') input.inputMode = 'decimal';
        input.placeholder = placeholder ?? '';
    }
    const name = element('span', '', `${label}${required ? '' : ' (opcional)'}`);
    if (picker) name.addEventListener('click', () => input.open());
    box.append(name, input);
    if (note) box.append(element('small', '', note));
    return box;
}

// Older Safari does not grow a field with its text.
function fit(field) {
    if (field.tagName !== 'TEXTAREA' || CSS.supports('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
}

// `hasShelf`: drafts are saved with a button, in the repository of the site.
export function openSheet({ desk, photos, sendingState, hasShelf }) {
    // The text on the sheet, or null when the list is on screen.
    let open = null;

    const editor = createEditor(find('.desk-body'), {
        photos,
        onChange() {
            change('content', editor.markdown());
            drawCover();
        },
        onSelect: () => drawTools(),
        onPhotosLeftOut: () => message('Las fotos no se copian al pegar. Añádelas con el botón Foto.'),
    });
    const fieldControls = () => all('[data-field]');

    function change(id, value) {
        if (!open || open.fields[id] === value) return;
        open.fields[id] = value;
        open.changed = new Date().toISOString();
        desk.put(open);
        drawActions();
        drawAsked();
    }

    // What he sees

    function drawSaved() {
        const { state } = desk.entries.get(open.id) ?? {};
        const line = find('.desk-saved');
        line.dataset.state = state ?? '';
        // A readout says only what is wrong: the rest changes each time he stops to think.
        line.setAttribute('aria-live', ['offline', 'refused'].includes(state) ? 'polite' : 'off');
        const words = { here: 'Guardado en este dispositivo', saved: hasShelf ? '' : 'Guardado', waiting: 'Guardando…', offline: 'Sin conexión. Guardado en este dispositivo.', refused: `Solo se ha guardado en este dispositivo. ${SUPPORT}` }[state] ?? '';
        if (line.textContent !== words) line.textContent = words;
    }

    function drawTools() {
        find('[data-run="redo"]').hidden = !editor.canRedo();
        const active = editor.active();
        for (const button of all('[data-run]')) if (button.dataset.run in active) button.setAttribute('aria-pressed', String(active[button.dataset.run]));
    }

    // The cover as it will be published: his own choice, or the first photo of the text.
    let shownCover;
    const coverName = () => (KINDS[open.kind].fields.find(({ id }) => id === 'image')?.label ?? 'foto').toLowerCase();
    async function drawCover() {
        const chosen = open.fields.image;
        const image = chosen || editor.photosIn()[0] || '';
        find('.desk-uncover').hidden = !chosen;
        find('.desk-cover .desk-pick span').textContent = `${chosen ? 'Cambiar' : image ? 'Elegir' : 'Añadir'} ${coverName()}`;
        find('.desk-cover-note').textContent = chosen ? photos.words(chosen) : image ? 'Mientras no elijas otra, es la primera foto del texto.' : 'Si no la añades, se usará la primera foto del texto.';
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

    // The button that waits for a second press.
    let asking = null;

    function drawActions() {
        const state = sendingState(open.id) ?? lifeOf(open);
        const isOnSite = isLive(open);
        const { button } = STATES[state];
        const publish = find('.desk-publish');
        publish.disabled = Boolean(button);
        publish.textContent = button ?? 'Publicar';
        if (!button && isOnSite) publish.append(element('span', '', '\u00a0cambios'));
        const store = find('.desk-store');
        store.hidden = !hasShelf || isOnSite;
        store.disabled = isWaiting(state) || state === 'stored';
        const withdraw = find('.desk-withdraw');
        withdraw.hidden = !isOnSite || isWaiting(state);
        if (asking !== withdraw) withdraw.textContent = 'Quitar de la web';
        const discard = find('.desk-discard');
        discard.hidden = !desk.entries.has(open.id) || isWaiting(state) || isLeaving(open);
        if (asking !== discard) discard.textContent = isOnSite ? 'Descartar cambios' : 'Borrar borrador';
        const link = open.result?.link ?? postOf(open)?.url;
        find('.desk-live').hidden = !link || !isOnSite;
        if (link) find('.desk-live').href = fresh(link);
    }

    let said = '';
    function message(words, { note = '', link = undefined, tone = '', steps = undefined } = {}) {
        const box = find('.desk-message');
        // A readout says again what is put again, and a drawing starts over.
        const saying = JSON.stringify([words, note, link, tone, steps?.names]);
        if (saying !== said || !['wait', 'done'].includes(tone)) {
            box.replaceChildren(...(words ? [element('p', '', words)] : []));
            if (note) box.append(element('p', 'desk-note', note));
            box.dataset.tone = tone;
            box.classList.toggle('has-steps', Boolean(steps));
            if (tone === 'done') box.prepend(checkMark());
            if (steps) {
                const list = element('ol', 'desk-steps');
                list.setAttribute('aria-hidden', 'true');
                list.append(...steps.names.map(name => element('li', '', name)));
                box.append(list, element('p', 'desk-step'));
            }
            if (link) {
                const view = element('a', 'btn btn-primary', 'Ver en la web');
                view.href = fresh(link);
                const back = element('a', '', 'Volver');
                back.href = '#';
                box.append(view, back);
            }
            box.hidden = !words;
        }
        said = saying;
        if (!steps) return;
        box.querySelectorAll('li').forEach((step, index) => { step.dataset.state = index < steps.at ? 'done' : index === steps.at ? 'now' : ''; });
        const line = `Paso ${steps.at + 1} de ${steps.names.length}: ${steps.names[steps.at].toLowerCase()}.`;
        if (box.querySelector('.desk-step').textContent !== line) box.querySelector('.desk-step').textContent = line;
    }

    function drawMessage() {
        const state = lifeOf(open);
        const copy = open.copy ? 'Es otra versión del mismo texto, editada a la vez en otro dispositivo. Quédate con una y borra la otra.' : '';
        const hasEnded = ['published', 'updated', 'late', 'unseen'].includes(state);
        message(describe(open, 'sheet') ?? copy, {
            note: describe(open, 'note'),
            link: hasEnded ? (open.result ?? progressOf(open)).link : undefined,
            tone: STATES[state].tone,
            steps: stepsOf(open, state),
        });
    }

    // What the form asks for and he has not written: { left, purpose }.
    let wants = null;
    const sayAsked = () => message(wants.left.length ? `Para ${wants.purpose} falta ${new Intl.ListFormat('es').format(wants.left.map(nameOf))}.` : '', { tone: 'missing' });
    function drawAsked() {
        if (!wants || find('.desk-message').dataset.tone !== 'missing') return;
        const left = missing(wants.left, open.fields);
        if (left.length === wants.left.length) return;
        wants.left = left;
        sayAsked();
    }
    function askFor(left, purpose = 'publicar') {
        wants = { left, purpose };
        sayAsked();
        preview(false);
        // The text itself is not a field: it has the editor.
        const fields = left.map(({ id }) => find(`[data-field="${id}"]`)).filter(Boolean);
        for (const field of fields) field.setAttribute('aria-invalid', 'true');
        if (fields.length) fields[0].focus();
        else editor.focus();
    }

    function askAgain({ id, label }) {
        wants = null;
        message(`${label}: escribe solo un número, como 12 o 12,50.`, { tone: 'missing' });
        preview(false);
        const input = find(`[data-field="${id}"]`);
        input.setAttribute('aria-invalid', 'true');
        input.focus();
    }

    function preview(on) {
        page.classList.toggle('is-preview', on);
        editor.setEditable(!on);
        for (const field of fieldControls()) field.readOnly = on;
        find('.desk-preview').hidden = hasShelf;
        find('.desk-preview').setAttribute('aria-pressed', String(on));
        find('.desk-preview').textContent = on ? 'Seguir editando' : 'Vista previa';
    }

    function show(text) {
        open = text;
        said = '';
        wants = null;
        ask(null);
        const { name, fields: form } = KINDS[text.kind];
        const card = form.some(({ id }) => id === 'content') ? '' : name;
        const asked = Object.fromEntries(form.map(field => [field.id, field]));
        for (const fact of all('.desk-fact')) {
            const input = fact.querySelector('[data-field]');
            const field = asked[input.dataset.field];
            fact.hidden = !field;
            if (!field) continue;
            if (field.type in PICKERS) {
                const day = `${field.label}: ${field.required ? 'elígela' : 'el día que lo publiques'}`;
                input.setup({ ...field, empty: field.type === 'date' ? day : askedIn(field) });
                continue;
            }
            fact.querySelector('span').textContent = field.label;
            input.placeholder = field.placeholder ?? field.label;
        }
        for (const id of ['title', 'description']) {
            const line = find(`.desk-sheet [data-field="${id}"]`);
            line.parentElement.hidden = !asked[id];
            if (!asked[id]) continue;
            line.placeholder = asked[id].placeholder ?? asked[id].label;
            line.setAttribute('aria-label', asked[id].label);
        }
        find('.desk-place').hidden = !asked.location;
        // These are written where the reader will see them. The year shares its line with the place: without one, it is one more field.
        const onSheet = ['title', 'description', 'category', 'date', 'image', 'content', ...(asked.location ? ['location', 'year'] : [])];
        find('.desk-fields').replaceChildren(...form.filter(({ id }) => !onSheet.includes(id)).map(control));
        for (const field of fieldControls()) {
            field.value = shown(field.dataset.type, text.fields[field.dataset.field] ?? '');
            field.removeAttribute('aria-invalid');
        }
        find('.desk-sheet').classList.toggle('is-card', Boolean(card));
        find('.desk-card-name').textContent = card;
        find('.desk-cover').hidden = Boolean(card);
        find('.desk-writing').hidden = Boolean(card);
        find('.desk-home').hidden = true;
        find('.desk-text').hidden = false;
        document.documentElement.classList.add('is-writing');
        document.title = `${titleOf(KINDS[text.kind], text.fields) || name} | Escribir`;
        openLink(false);
        preview(false);
        fieldControls().forEach(fit);
        if (!card) {
            editor.load(text.fields.content);
            shownCover = undefined;
            drawCover();
        }
        drawSaved();
        drawActions();
        drawMessage();
        scrollTo(0, 0);
    }

    // What he does

    find('.desk-text').addEventListener('input', ({ target }) => {
        const id = target.dataset.field;
        if (!id) return;
        fit(target);
        target.removeAttribute('aria-invalid');
        if (!wants && find('.desk-message').dataset.tone === 'missing' && !all('[aria-invalid]').length) message('');
        change(id, written(target));
    });
    find('.desk-text').addEventListener('change', ({ target }) => {
        if (target.dataset.type !== 'url') return;
        target.value = fullAddress(target.value.trim());
        change(target.dataset.field, target.value);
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
    const linkForm = find('.desk-link');
    function openLink(on) {
        linkForm.hidden = !on;
        tools.querySelector('[data-run="link"]').setAttribute('aria-expanded', String(on));
    }
    // A press must not take the cursor out of the text.
    tools.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });
    tools.addEventListener('click', ({ target }) => {
        const run = target.closest('button')?.dataset.run;
        if (!run) return;
        if (run !== 'link') {
            editor.run(run);
            return;
        }
        openLink(linkForm.hidden);
        if (linkForm.hidden) return;
        linkForm.elements[0].value = editor.link();
        linkForm.querySelector('button[type="button"]').hidden = !editor.link();
        linkForm.elements[0].focus({ preventScroll: true });
    });
    linkForm.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        openLink(false);
        editor.focus();
    });
    linkForm.addEventListener('submit', event => {
        event.preventDefault();
        const [address] = linkForm.elements;
        address.value = fullAddress(address.value.trim());
        if (!address.reportValidity()) return;
        editor.setLink(address.value);
        openLink(false);
    });
    linkForm.querySelector('button[type="button"]').addEventListener('click', () => {
        editor.setLink('');
        openLink(false);
    });

    tools.querySelector('input[type="file"]').addEventListener('change', ({ target }) => {
        editor.addPhotos(Array.from(target.files));
        target.value = '';
    });
    find('.desk-cover input').addEventListener('change', ({ target }) => {
        const [file] = target.files;
        target.value = '';
        if (!file) return;
        change('image', photos.add(file));
        drawCover();
    });
    find('.desk-uncover').addEventListener('click', () => {
        change('image', '');
        drawCover();
    });
    find('.desk-preview').addEventListener('click', () => preview(!page.classList.contains('is-preview')));

    // A file dropped outside the text would replace the page.
    document.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
    document.addEventListener('drop', event => {
        if (event.defaultPrevented || !event.dataTransfer?.files.length) return;
        event.preventDefault();
        const files = pictures(event.dataTransfer);
        if (open && files.length && 'content' in open.fields) editor.addPhotos(files);
    });

    // Two presses for what cannot be taken back. A double click is one. It waits for the second one as long as it takes, until
    // he presses something else.
    function ask(button) {
        asking?.removeAttribute('data-asking');
        asking = button;
        asking?.setAttribute('data-asking', '');
        if (open) drawActions();
    }
    function twice(button, words, act) {
        let asked = 0;
        button.addEventListener('click', () => {
            if (asking === button) {
                if (Date.now() - asked < 700) return;
                ask(null);
                act();
                return;
            }
            asked = Date.now();
            ask(button);
            button.textContent = words;
        });
    }
    document.addEventListener('click', ({ target }) => { if (asking && !asking.contains(target)) ask(null); });
    document.addEventListener('keydown', ({ key }) => { if (asking && key === 'Escape') ask(null); });

    return {
        get text() { return open; },
        show,
        // The same text under another name: nothing moves on the sheet.
        rename(copy) {
            open = copy;
            drawActions();
        },
        close() {
            open = null;
            find('.desk-text').hidden = true;
            document.documentElement.classList.remove('is-writing');
        },
        askAgain,
        askFor,
        drawActions,
        drawMessage,
        drawSaved,
        // Takes him to the button that shows it on the web, unless he is writing.
        focusEnd() {
            const { activeElement } = document;
            if (!activeElement || activeElement === document.body || activeElement.closest('.desk-bar')) find('.desk-message .btn')?.focus({ preventScroll: true });
        },
        message,
        photoChanged() {
            editor.photoChanged();
            if (open && 'content' in open.fields) drawCover();
        },
        twice,
    };
}
