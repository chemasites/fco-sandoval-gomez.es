// Where a text stands: a draft, on its way to the site or on it, and the words that say so.
import { all, page } from './dom.js';
import { SUPPORT } from './kinds.js';
import { progressOf } from './progress.js';
import { stateOf } from './texts.js';

const FAILED = `No se ha publicado por un error de la web. Tu texto está guardado. ${SUPPORT}`;
const USUAL = 'Suele tardar cerca de un minuto. Puedes cerrar la página.';
const LONGER = 'Tarda un poco más de lo habitual, pero sigue en marcha. Puedes cerrar la página.';
// What he reads in each state: in the list, over the sheet with a note below, and on the button when he cannot publish.
export const STATES = {
    draft: { list: 'Sin publicar.' },
    edited: { list: 'Con cambios sin publicar.' },
    publishing: { list: 'Publicando…', sheet: 'Publicando…', note: USUAL, tone: 'wait', button: 'Publicando…' },
    updating: { list: 'Publicando los cambios…', sheet: 'Publicando los cambios…', note: USUAL, tone: 'wait', button: 'Publicando…' },
    withdrawing: { list: 'Quitando de la web…', sheet: 'Quitando de la web…', note: USUAL, tone: 'wait', button: 'Quitando…' },
    storing: { list: 'Guardando el borrador…', sheet: 'Guardando el borrador…', note: USUAL, tone: 'wait', button: 'Publicar' },
    deleting: { list: 'Borrando…', sheet: 'Borrando el borrador…', note: USUAL, tone: 'wait', button: 'Publicar' },
    stored: { list: 'Guardado como borrador.', sheet: 'Guardado como borrador.', note: 'No sale en la web, y puedes seguir en otro dispositivo.', tone: 'done' },
    late: { list: 'Hecho. La web se pondrá al día en unos minutos.', sheet: 'El cambio está hecho, pero la web aún enseña la versión anterior.', note: 'Suele ponerse al día en unos minutos. Puedes cerrar la página.', tone: 'wait' },
    unseen: { list: 'Hecho, sin comprobar en la web.', sheet: 'El cambio está hecho, pero no se ha podido comprobar que la web ya esté al día.', note: 'Mira la web para asegurarte.' },
    slow: { list: 'Está tardando más de lo habitual.', sheet: 'Está tardando más de lo habitual. Tu texto está guardado: espera un poco o vuelve a intentarlo.' },
    published: { list: 'Publicado. Ya se ve en la web.', sheet: 'Publicado. Ya se puede ver en la web.', tone: 'done', button: 'Publicado' },
    updated: { list: 'Cambios publicados. Ya se ven en la web.', sheet: 'Cambios publicados. Ya se pueden ver en la web.', tone: 'done', button: 'Publicado' },
    withdrawn: { list: 'Ya no está en la web.', sheet: 'Ya no está en la web.', note: 'El texto sigue en tus borradores y puedes volver a publicarlo.', tone: 'done' },
    // The answer brings the words.
    rejected: {},
    failed: { list: FAILED, sheet: FAILED },
};

// The posts of the site, by the address that opens each one here.
export const posts = new Map(all('.desk-web li').map(row => {
    const { file, issue } = row.dataset;
    return [row.querySelector('a').hash.slice(1), { file, issue: Number(issue) || undefined, row, url: row.querySelector('a:last-child').href }];
}));

export const isSame = (text, { file, issue }) => text.file === file || Boolean(issue && text.issue === issue);
export const postOf = text => Array.from(posts.values()).find(post => isSame(text, post));

// On the site: what the last answer said, or else what the list of the page says.
export const isLive = text => text.live ?? Boolean(text.file || postOf(text));
export function lifeOf(text) {
    const state = stateOf(text, isLive(text));
    if (!text.result) return progressOf(text)?.isLate ? 'late' : state;
    return text.result.isUnseen && ['published', 'updated', 'withdrawn'].includes(state) ? 'unseen' : state;
}
export const isWaiting = state => ['publishing', 'updating', 'withdrawing', 'storing', 'deleting'].includes(state);
// What he sees is what the site has or is about to have: he has typed nothing since he published it.
export const isAsPublished = text => text.sent?.action === 'publish' && text.changed === text.sent.changed && ['published', 'updated', 'late', 'unseen'].includes(lifeOf(text));
// The list of this page has the post. One made before he sent the text cannot have it yet.
export const isListed = text => page.dataset.built >= text.sent.at && postOf(text)?.issue === text.issue;
// His copy goes away by itself, now or when he opens a newer page. One whose post is gone from the site would stay for ever.
export const isLeaving = text => ['published', 'updated'].includes(lifeOf(text)) && (page.dataset.built < text.sent.at || isListed(text));
export function describe(text, place) {
    const state = lifeOf(text);
    if (place === 'note' && isWaiting(state) && Date.now() - Date.parse(text.sent.at) > Number(page.dataset.usual)) return LONGER;
    return state === 'rejected' && place !== 'note' ? `No se ha publicado. ${text.result.words}` : STATES[state][place];
}
