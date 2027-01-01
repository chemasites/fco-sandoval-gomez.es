// What the page tells him over the sheet: words, a note, the steps of a publication and the way to see it on the web.
import { checkMark, element, find, fresh } from './dom.js';
import { sayStep } from './progress.js';

// What the box says now. Nothing when another text takes the sheet.
let said = '';
export const forgetMessage = () => { said = ''; };

export function message(words, { note = '', link = undefined, tone = '', steps = undefined } = {}) {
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
    const line = sayStep(steps);
    if (box.querySelector('.desk-step').textContent !== line) box.querySelector('.desk-step').textContent = line;
}
