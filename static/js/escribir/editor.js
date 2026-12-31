// The sheet: the author writes on the page as readers will see it.
import {
    EditorState, EditorView, InputRule, NodeSelection, Plugin, TextSelection, baseKeymap, chainCommands, dropCursor, exitCode,
    gapCursor, history, inputRules, keymap, lift, liftListItem, redo, setBlockType, splitListItem, textblockTypeInputRule,
    toggleMark, undo, wrapIn, wrapInList, wrappingInputRule,
} from '../vendor/prosemirror.js';
import { parse, schema, serialize } from './markdown.js';

const { nodes, marks } = schema;
const isUrl = text => /^https?:\/\/\S+$/.test(text.trim());

const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
};

function parentOfType(state, type) {
    const { $from } = state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type === type) return true;
    return false;
}

const newLine = chainCommands(exitCode, (state, dispatch) => {
    dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
    return true;
});

// There is always a line to go on writing, also after a photo.
const lastLine = new Plugin({
    appendTransaction: (transactions, before, { doc, tr }) =>
        (doc.lastChild.type === nodes.paragraph ? null : tr.insert(doc.content.size, nodes.paragraph.create())),
});

const placeholder = text => new Plugin({
    props: { attributes: ({ doc }) => (doc.childCount === 1 && doc.firstChild.type === nodes.paragraph && !doc.textContent ? { 'data-placeholder': text } : {}) },
});

const plugins = [
    inputRules({
        rules: [
            textblockTypeInputRule(/^(#{2,3})\s$/, nodes.heading, match => ({ level: match[1].length })),
            wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
            wrappingInputRule(/^\s*[-*]\s$/, nodes.bullet_list),
            wrappingInputRule(/^(\d+)[.)]\s$/, nodes.ordered_list, match => ({ order: Number(match[1]) })),
            new InputRule(/\.\.\.$/, '…'),
        ],
    }),
    keymap({
        'Mod-z': undo,
        'Shift-Mod-z': redo,
        'Mod-y': redo,
        'Mod-b': toggleMark(marks.strong),
        'Mod-i': toggleMark(marks.em),
        Enter: splitListItem(nodes.list_item),
        'Shift-Enter': newLine,
    }),
    keymap(baseKeymap),
    dropCursor({ width: 2, class: 'desk-drop' }),
    gapCursor(),
    history(),
    lastLine,
    placeholder('Escribe o pega aquí tu texto'),
];

// Word pastes a list as lines that start with a bullet and some space. Empty lines are only space, and are gone by now.
function withLists(lines) {
    const found = [];
    let items = [];
    const close = () => {
        if (items.length) found.push(nodes.bullet_list.create(null, items));
        items = [];
    };
    for (const line of lines) {
        const bullet = line.type === nodes.paragraph && /^[·•▪§o][\s\u00a0]{2,}/.exec(line.textContent);
        if (bullet) items.push(nodes.list_item.create(null, line.cut(bullet[0].length)));
        else {
            close();
            found.push(line);
        }
    }
    close();
    return found;
}

function setSide(view, pos, side) {
    const { doc, tr } = view.state;
    const $pos = doc.resolve(pos);
    const photo = $pos.nodeAfter;
    let at = pos;
    if ($pos.parent.type === nodes.beside) {
        const start = $pos.before();
        if (side) tr.setNodeMarkup(start, null, { side });
        else {
            tr.replaceWith(start, start + $pos.parent.nodeSize, $pos.parent.content);
            at = start;
        }
    } else if (side) {
        const end = pos + photo.nodeSize;
        const next = doc.resolve(end).nodeAfter;
        const text = next?.type === nodes.paragraph ? next : null;
        tr.replaceWith(pos, end + (text?.nodeSize ?? 0), nodes.beside.create({ side }, [photo, text ?? nodes.paragraph.create()]));
        at = pos + 1;
    }
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView());
    view.focus();
}

function removePhoto(view, pos) {
    const { doc, tr } = view.state;
    const $pos = doc.resolve(pos);
    if ($pos.parent.type === nodes.beside) {
        const start = $pos.before();
        tr.replaceWith(start, start + $pos.parent.nodeSize, $pos.parent.content.cut($pos.nodeAfter.nodeSize));
    } else {
        tr.delete(pos, pos + $pos.nodeAfter.nodeSize);
    }
    view.dispatch(tr);
    view.focus();
}

// Small drawings of where the photo sits: across the column, or with the text beside it.
const drawing = shapes => `<svg aria-hidden="true" viewBox="0 0 24 24">${shapes}</svg>`;
const PLACES = {
    null: drawing('<rect x="3" y="6" width="18" height="12" fill="currentColor"/>'),
    left: drawing('<rect x="3" y="5" width="9" height="9" fill="currentColor"/><path d="M15 6h6M15 10h6M15 14h6M3 18h18"/>'),
    right: drawing('<rect x="12" y="5" width="9" height="9" fill="currentColor"/><path d="M3 6h6M3 10h6M3 14h6M3 18h18"/>'),
};

class PhotoView {
    constructor(node, view, getPos, photos) {
        Object.assign(this, { node, view, getPos, photos });
        this.dom = element('figure', 'desk-photo');
        this.image = element('img');
        this.words = element('span', 'desk-photo-state');
        this.retry = element('button', '', 'Reintentar');
        const tools = element('div', 'desk-photo-tools');
        tools.setAttribute('role', 'group');
        tools.setAttribute('aria-label', 'Posición de la foto');
        this.sides = new Map([[null, 'Ancho completo'], ['left', 'A la izquierda del texto'], ['right', 'A la derecha del texto']].map(([side, label]) => {
            const button = element('button');
            button.innerHTML = PLACES[side];
            button.title = label;
            button.setAttribute('aria-label', label);
            button.addEventListener('click', () => setSide(view, getPos(), side));
            return [side, button];
        }));
        const remove = element('button', 'desk-photo-remove', 'Quitar');
        remove.addEventListener('click', () => removePhoto(view, getPos()));
        this.alt = element('input', 'desk-photo-alt');
        this.alt.placeholder = 'Describe la foto';
        this.alt.setAttribute('aria-label', 'Descripción de la foto, para quien no puede verla');
        this.alt.addEventListener('change', () => view.dispatch(view.state.tr.setNodeMarkup(getPos(), null, { ...this.node.attrs, alt: this.alt.value.trim(), source: null })));
        tools.append(...this.sides.values(), remove);
        for (const button of [...tools.querySelectorAll('button'), this.retry]) button.type = 'button';
        this.retry.addEventListener('click', () => {
            photos.retry(this.node.attrs.src);
            this.load();
        });
        this.dom.append(this.image, this.words, this.retry, tools, this.alt);
        this.load();
    }

    async load() {
        this.draw();
        const url = await this.photos.url(this.node.attrs.src);
        if (url) this.image.src = url;
        if (this.dom.isConnected) this.draw();
    }

    draw() {
        const $pos = this.view.state?.doc.resolve(this.getPos());
        const side = $pos?.parent.type === nodes.beside ? $pos.parent.attrs.side : null;
        this.dom.classList.toggle('media-image', Boolean(side));
        this.sides.forEach((button, name) => button.setAttribute('aria-pressed', String(name === side)));
        this.image.alt = this.node.attrs.alt;
        if (document.activeElement !== this.alt) this.alt.value = this.node.attrs.alt;
        this.showState(this.photos.state(this.node.attrs.src));
    }

    showState(state) {
        this.dom.dataset.state = state;
        this.words.textContent = { sending: 'Subiendo…', failed: 'La foto no se ha subido.', missing: 'Esta foto no se llegó a subir. Quítala y añádela otra vez.', unloaded: 'No se ha podido cargar la foto.' }[state] ?? '';
        this.retry.hidden = !['failed', 'unloaded'].includes(state);
    }

    update(node) {
        if (node.type !== nodes.photo || node.attrs.src !== this.node.attrs.src) return false;
        this.node = node;
        this.draw();
        return true;
    }

    selectNode() { this.dom.classList.add('is-selected'); }

    deselectNode() { this.dom.classList.remove('is-selected'); }

    stopEvent(event) { return Boolean(event.target.closest?.('.desk-photo-tools, .desk-photo-alt, button')); }

    ignoreMutation() { return true; }
}

// What came with the post and cannot be edited here.
function keptView(node, label) {
    if (node.type !== nodes.gallery) {
        const dom = element('div', 'desk-kept');
        dom.append(element('p', '', label));
        return { dom };
    }
    const dom = element('div', 'gallery');
    const grid = dom.appendChild(element('div', 'gallery-grid'));
    for (const path of node.attrs.images) {
        const image = grid.appendChild(element('figure', 'gallery-item')).appendChild(element('img'));
        image.src = path.replace(/^images\//, '/images/');
        image.alt = '';
    }
    return { dom };
}

export function createEditor(place, { photos, onChange, onSelect, onPhotosLeftOut }) {
    const photoViews = new Set();
    const view = new EditorView(place, {
        state: EditorState.create({ doc: parse(''), plugins }),
        attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texto', spellcheck: 'true', lang: 'es' },
        nodeViews: {
            photo(node, editor, getPos) {
                const photo = new PhotoView(node, editor, getPos, photos);
                photo.destroy = () => photoViews.delete(photo);
                photoViews.add(photo);
                return photo;
            },
            gallery: node => keptView(node),
            raw: node => keptView(node, /<youtube/.test(node.attrs.text) ? 'Vídeo de YouTube' : 'Este bloque no se puede editar aquí. Se publicará tal como está.'),
        },
        dispatchTransaction(transaction) {
            view.updateState(view.state.apply(transaction));
            photoViews.forEach(photo => photo.draw());
            if (transaction.docChanged) onChange();
            onSelect();
        },
        handlePaste(_, event) {
            const files = pictures(event.clipboardData);
            const text = event.clipboardData.getData('text/plain');
            // Word sends a picture of the text next to the text itself.
            if (files.length && !text.trim()) {
                addPhotos(files);
                return true;
            }
            if (isUrl(text) && !view.state.selection.empty) return toggleMark(marks.link, { href: text.trim() })(view.state, view.dispatch);
            return false;
        },
        handleDrop(_, event, slice, moved) {
            const files = moved ? [] : pictures(event.dataTransfer);
            if (!files.length) return false;
            event.preventDefault();
            addPhotos(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
            return true;
        },
        // The clipboard names the photos of a document, but does not bring them.
        transformPastedHTML(html) {
            if (/<img(?![^>]*data-photo)/i.test(html)) setTimeout(onPhotosLeftOut);
            return html;
        },
        transformPasted(slice) {
            const content = withLists(slice.content.content.filter(node => node.type !== nodes.paragraph || node.textContent.trim()));
            const listed = content.some((node, index) => node !== slice.content.maybeChild(index) && node.type === nodes.bullet_list);
            if (!listed && content.length === slice.content.childCount) return slice;
            const open = side => (listed ? 0 : Math.min(side, 1));
            return new slice.constructor(slice.content.constructor.from(content), open(slice.openStart), open(slice.openEnd));
        },
    });

    const pictures = data => Array.from(data?.files ?? []).filter(file => file.type.startsWith('image/'));

    // A photo goes on its own line: in the empty one where the cursor is, or after the current one.
    function insert(addresses, at) {
        const { doc, tr, selection } = view.state;
        const $at = at === undefined ? selection.$from : doc.resolve(at);
        const line = $at.depth ? $at.node(1) : null;
        const isEmpty = line?.type === nodes.paragraph && !line.textContent;
        const start = line ? (isEmpty ? $at.before(1) : $at.after(1)) : $at.pos;
        const added = addresses.map(src => nodes.photo.create({ src }));
        tr.replaceWith(start, isEmpty ? $at.after(1) : start, added);
        const end = start + added.length;
        if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, nodes.paragraph.create());
        const next = tr.doc.resolve(end).nodeAfter;
        tr.setSelection(next.isTextblock ? TextSelection.create(tr.doc, end + 1) : NodeSelection.create(tr.doc, end - 1));
        view.dispatch(tr.scrollIntoView());
    }

    async function addPhotos(files, at) {
        const addresses = [];
        let unread = 0;
        for (const file of files) {
            try { addresses.push(await photos.add(file)); } catch { unread += 1; }
        }
        if (addresses.length) insert(addresses, at);
        return unread;
    }

    const linkHere = () => marks.link.isInSet(view.state.selection.$from.marks()) || marks.link.isInSet(view.state.selection.$from.nodeAfter?.marks ?? []);
    const commands = {
        bold: toggleMark(marks.strong),
        italic: toggleMark(marks.em),
        heading: (state, dispatch) => setBlockType(parentOfType(state, nodes.heading) ? nodes.paragraph : nodes.heading)(state, dispatch),
        quote: (state, dispatch) => (parentOfType(state, nodes.blockquote) ? lift : wrapIn(nodes.blockquote))(state, dispatch),
        list: (state, dispatch) => (parentOfType(state, nodes.list_item) ? liftListItem(nodes.list_item) : wrapInList(nodes.bullet_list))(state, dispatch),
        undo,
        redo,
    };

    return {
        addPhotos,
        load(markdown) {
            view.updateState(EditorState.create({ doc: parse(markdown), plugins }));
            photoViews.forEach(photo => photo.draw());
            onSelect();
        },
        markdown: () => serialize(view.state.doc),
        photosIn() {
            const found = [];
            view.state.doc.descendants(node => { if (node.type === nodes.photo) found.push(node.attrs.src); });
            return found;
        },
        photoChanged: () => photoViews.forEach(photo => photo.draw()),
        run(name) {
            commands[name](view.state, view.dispatch);
            view.focus();
        },
        // What is on where the cursor is, for the buttons.
        active() {
            const { state } = view;
            const { $from, empty } = state.selection;
            const has = mark => Boolean(empty ? mark.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark($from.pos, state.selection.to, mark));
            return {
                bold: has(marks.strong),
                italic: has(marks.em),
                link: Boolean(linkHere()),
                heading: parentOfType(state, nodes.heading),
                quote: parentOfType(state, nodes.blockquote),
                list: parentOfType(state, nodes.list_item),
            };
        },
        link: () => linkHere()?.attrs.href ?? '',
        // Without selected words, the address itself becomes the link.
        setLink(href) {
            const { state } = view;
            let { from, to } = state.selection;
            const { tr } = state;
            const current = linkHere();
            if (from === to && current) {
                const start = state.selection.$from.start();
                state.selection.$from.parent.forEach((child, offset) => {
                    if (current.isInSet(child.marks) && start + offset <= from && from <= start + offset + child.nodeSize) [from, to] = [start + offset, start + offset + child.nodeSize];
                });
            }
            if (href && from === to) {
                tr.insertText(href, from);
                to = from + href.length;
            }
            tr.removeMark(from, to, marks.link);
            if (href) tr.addMark(from, to, marks.link.create({ href }));
            view.dispatch(tr);
            view.focus();
        },
        setEditable: editable => view.setProps({ editable: () => editable }),
        focus: () => view.focus(),
    };
}
