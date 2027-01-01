// The buttons that give shape to the text, and the form for the address of a link.
import { all, find } from './dom.js';
import { fullAddress } from './texts.js';

export function openTools(editor) {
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

    return {
        openLink,
        // What is on where the cursor is.
        draw() {
            find('[data-run="redo"]').hidden = !editor.canRedo();
            const active = editor.active();
            for (const button of all('[data-run]')) if (button.dataset.run in active) button.setAttribute('aria-pressed', String(active[button.dataset.run]));
        },
    };
}
