// Where a text stands: a draft, on its way to the site or on it, and the words that say so.
import { all } from './dom.js';
import { stateOf } from './texts.js';

const FAILED = 'No se ha publicado por un error de la web. Tu texto está guardado. Avisa a Chema.';
// What he reads in each state: in the list, over the sheet, and on the button when he cannot publish.
export const STATES = {
    draft: { list: 'Sin publicar.' },
    edited: { list: 'Con cambios sin publicar.' },
    publishing: { list: 'Publicando…', sheet: 'Publicando. Tarda unos 2 minutos. Puedes cerrar la página.', tone: 'wait', button: 'Publicando…' },
    withdrawing: { list: 'Quitando de la web…', sheet: 'Quitando de la web. Tarda unos 2 minutos. Puedes cerrar la página.', tone: 'wait', button: 'Quitando…' },
    slow: { list: 'Está tardando más de lo habitual.', sheet: 'Está tardando más de lo habitual. Tu texto está guardado: espera un poco o vuelve a intentarlo.' },
    published: { list: 'Publicado.', sheet: 'Publicado. Ya se puede ver en la web.', tone: 'done', button: 'Publicado' },
    withdrawn: { list: 'Ya no está en la web.', sheet: 'Ya no está en la web. El texto sigue en tus borradores y puedes volver a publicarlo.' },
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
export const lifeOf = text => stateOf(text, isLive(text));
export const isWaiting = state => ['publishing', 'withdrawing'].includes(state);
export const describe = (text, place) => (lifeOf(text) === 'rejected' ? `No se ha publicado. ${text.result.words}` : STATES[lifeOf(text)][place]);
