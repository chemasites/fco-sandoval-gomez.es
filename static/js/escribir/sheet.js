// The text on the sheet: its fields, its cover, its buttons, and what the page tells him about it.
import { all, element, find, fresh, page, pictures } from './dom.js';
import { createEditor } from './editor.js';
import { STATES, describe, isLive, isWaiting, lifeOf, postOf } from './states.js';
import { KINDS } from './texts.js';

// His words for what GitHub's forms call otherwise.
const LABELS = {
    original_title: 'Título original, si está en otro idioma',
    link_url: 'Enlace al trabajo',
    source: 'Medio',
    url: 'Enlace a la publicación',
};
const NAMES = { description: 'el resumen', location: 'el lugar', source: 'el medio', url: 'el enlace' };
const UNREAD = 'No se puede leer esta foto. Guárdala como JPG e inténtalo de nuevo.';

const nameOf = ({ id, label }) => NAMES[id] ?? (label === 'Categoría' ? 'la categoría' : `el ${label.toLowerCase()}`);

function control({ id, label, placeholder, required }) {
    const box = element('label');
    const input = element('input');
    input.dataset.field = id;
    input.type = /url$/.test(id) ? 'url' : 'text';
    input.placeholder = placeholder ?? '';
    box.append(element('span', '', `${LABELS[id] ?? label}${required ? '' : ' (opcional)'}`), input);
    return box;
}

// Older Safari does not grow a field with its text.
function fit(field) {
    if (field.tagName !== 'TEXTAREA' || CSS.supports('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
}

export function openSheet({ desk, photos, forms, isSending }) {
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
        drawDate();
        drawActions();
    }

    // What he sees

    function drawDate() {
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
        const image = chosen || editor.photosIn()[0] || '';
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

    function drawActions() {
        const state = isSending(open.id) ? 'publishing' : lifeOf(open);
        const isOnSite = isLive(open);
        const { button } = STATES[state];
        const publish = find('.desk-publish');
        publish.disabled = Boolean(button);
        publish.textContent = button ?? 'Publicar';
        if (!button && isOnSite) publish.append(element('span', '', '\u00a0cambios'));
        const withdraw = find('.desk-withdraw');
        withdraw.hidden = !isOnSite || isWaiting(state);
        withdraw.textContent = 'Quitar de la web';
        const discard = find('.desk-discard');
        discard.hidden = !desk.entries.has(open.id) || isWaiting(state);
        discard.textContent = isOnSite ? 'Descartar cambios' : 'Borrar borrador';
        const link = open.result?.link ?? postOf(open)?.url;
        find('.desk-live').hidden = !link || !isOnSite;
        if (link) find('.desk-live').href = fresh(link);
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
        const state = lifeOf(open);
        const copy = open.copy ? 'Es otra versión del mismo texto, editada a la vez en otro dispositivo. Quédate con una y borra la otra.' : '';
        message(describe(open, 'sheet') ?? copy, { link: state === 'published' && open.result.link, tone: STATES[state].tone });
    }

    // What the form asks for and he has not written.
    function askFor(missing) {
        message(`Para publicar falta ${new Intl.ListFormat('es').format(missing.map(nameOf))}.`, { tone: 'missing' });
        preview(false);
        for (const { id } of missing) find(`[data-field="${id}"]`).setAttribute('aria-invalid', 'true');
        find(`[data-field="${missing[0].id}"]`).focus();
    }

    function preview(on) {
        page.classList.toggle('is-preview', on);
        editor.setEditable(!on);
        for (const field of fieldControls()) field.readOnly = on;
        find('.desk-preview').setAttribute('aria-pressed', String(on));
        find('.desk-preview').textContent = on ? 'Seguir editando' : 'Vista previa';
    }

    function show(text) {
        open = text;
        const { name, card = '' } = KINDS[text.kind];
        const form = forms[text.kind];
        const asked = Object.fromEntries(form.map(field => [field.id, field]));
        for (const fact of all('.desk-fact')) fact.hidden = !(fact.querySelector('[data-field]').dataset.field in asked);
        if (asked.category) find('select[data-field="category"]').replaceChildren(new Option(`Selecciona ${nameOf(asked.category)}`, ''), ...asked.category.options.map(option => new Option(option)));
        find('.desk-place').hidden = !asked.location;
        // These are written where the reader will see them. The year shares its line with the place: without one, it is one more field.
        const onSheet = ['title', 'description', 'category', 'date', 'image', 'content', ...(asked.location ? ['location', 'year'] : [])];
        find('.desk-fields').replaceChildren(...form.filter(({ id }) => !onSheet.includes(id)).map(control));
        for (const field of fieldControls()) {
            field.value = text.fields[field.dataset.field] ?? '';
            field.removeAttribute('aria-invalid');
        }
        find('.desk-sheet').classList.toggle('is-card', Boolean(card));
        find('.desk-card-name').textContent = card;
        find('.desk-cover').hidden = Boolean(card);
        find('.desk-writing').hidden = Boolean(card);
        find('.desk-home').hidden = true;
        find('.desk-text').hidden = false;
        document.documentElement.classList.add('is-writing');
        document.title = `${text.fields.title || name} | Escribir`;
        openLink(false);
        preview(false);
        fieldControls().forEach(fit);
        if (!card) {
            editor.load(text.fields.content);
            shownCover = undefined;
            drawCover();
        }
        drawDate();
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
        linkForm.elements[0].focus();
    });
    linkForm.addEventListener('submit', event => {
        event.preventDefault();
        editor.setLink(linkForm.elements[0].value.trim());
        openLink(false);
    });
    linkForm.querySelector('button[type="button"]').addEventListener('click', () => {
        editor.setLink('');
        openLink(false);
    });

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
        const files = pictures(event.dataTransfer);
        if (open && files.length && 'content' in open.fields && await editor.addPhotos(files)) message(UNREAD);
    });

    // Two presses for what cannot be taken back. A double click is one.
    function twice(button, words, act) {
        let asked = 0;
        button.addEventListener('click', () => {
            if (button.textContent === words) {
                if (Date.now() - asked > 700) act();
                return;
            }
            asked = Date.now();
            button.textContent = words;
            setTimeout(() => { if (open) drawActions(); }, 5000);
        });
    }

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
        askFor,
        drawActions,
        drawMessage,
        drawSaved,
        message,
        photoChanged: editor.photoChanged,
        twice,
    };
}
