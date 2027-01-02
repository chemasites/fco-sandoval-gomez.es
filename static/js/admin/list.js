// His drafts and the posts of the site, as two lists.
import { all, checkMark, element, find, fresh } from './dom.js';
import { KINDS } from './kinds.js';
import { sayStep, stepsOf } from './progress.js';
import { STATES, describe, isSame, isWaiting, lifeOf, posts } from './states.js';
import { photosOf, titleOf } from './texts.js';

const when = date => new Date(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function openList({ desk, photos }) {
    // A draft of a kind that the site no longer has stays in the repository, out of sight.
    const texts = () => Array.from(desk.entries.values(), ({ text }) => text).filter(({ kind }) => KINDS[kind]);
    const workingCopy = post => texts().find(text => isSame(text, post));

    // What it says under its title, and the mark beside it.
    function fillWords(row, text) {
        const state = lifeOf(text);
        const { tone } = STATES[state];
        const steps = stepsOf(text, state);
        row.dataset.state = tone === 'wait' ? 'waiting' : ['rejected', 'failed'].includes(state) ? 'failed' : '';
        const line = row.querySelector('p');
        const edited = isWaiting(state) || !text.changed ? '' : `Editado el ${when(text.changed)}.`;
        const words = `${KINDS[text.kind].name} · ${describe(text, 'list')} ${steps ? sayStep(steps) : edited}`;
        if (line.textContent === words) return;
        line.textContent = words;
        if (tone === 'done') line.prepend(checkMark());
    }

    function rowOf(text) {
        const row = element('li');
        row.dataset.id = text.id;
        const [cover] = photosOf(text);
        if (cover) {
            const image = element('img');
            image.alt = '';
            photos.url(cover).then(url => { if (url) image.src = url; else image.remove(); });
            row.append(image);
        }
        const link = element('a', '', `${titleOf(KINDS[text.kind], text.fields) || 'Sin título'}${text.copy ? ' (otra versión)' : ''}`);
        link.href = `#${text.id}`;
        const title = element('h3');
        title.append(link);
        const words = element('div', 'desk-row');
        words.append(title, element('p'));
        row.append(words);
        fillWords(row, text);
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
    }

    function draw() {
        const drafts = texts().sort((a, b) => b.changed.localeCompare(a.changed));
        find('.desk-open').replaceChildren(...drafts.map(rowOf));
        find('.desk-drafts').hidden = !drafts.length;
        posts.forEach(post => {
            const text = workingCopy(post) ?? {};
            const state = lifeOf(text);
            post.row.hidden = state === 'withdrawn' || (state === 'unseen' && !text.live);
        });
    }

    // A site with few posts has no search.
    find('#desk-find')?.addEventListener('input', ({ target }) => {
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

    return {
        draw,
        // The rest of the row stays, and the focus with it.
        drawWords(text) {
            const row = all('.desk-open li').find(({ dataset }) => dataset.id === text.id);
            if (row) fillWords(row, text);
        },
        workingCopy,
    };
}
