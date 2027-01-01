// How a change gets to the web: the step it is in, and whether readers can see it already.
import { all, page } from './dom.js';

// Texts that the site is working on, by their id: { step, link, isLate }, and `at`, the sending they belong to. Only while this
// page is open.
const known = new Map();
export const progressOf = ({ id, sent }) => (known.has(id) && known.get(id).at === sent?.at ? known.get(id) : undefined);
export const setProgress = ({ id, sent }, now) => known.set(id, { ...now, at: sent?.at });

// The first one is done when GitHub has the text, and the last one when this page has seen it on the web.
const STEPS = {
    publishing: ['Enviar', 'Preparar la página', 'Subir a la web', 'Ya se ve'],
    updating: ['Enviar', 'Preparar los cambios', 'Subir a la web', 'Ya se ven'],
    withdrawing: ['Enviar', 'Preparar la web', 'Actualizar la web', 'Ya no se ve'],
};
export const stepsOf = (text, state) => (STEPS[state] ? { names: STEPS[state], at: progressOf(text)?.step ?? 1 } : undefined);

export const sayStep = ({ names, at }) => `Paso ${at + 1} de ${names.length}: ${names[at].toLowerCase()}.`;

const homes = page.dataset.pages.split(' ');
const lists = Object.fromEntries(all('.desk-web details').map(({ dataset }) => [dataset.kind, dataset.pages.split(' ')]));

// Asks for the page past the copy of the browser and puts the new one in its place, so he does not find the old one later.
async function load(url) {
    const answer = await fetch(new URL(url, location.href).pathname, { cache: 'reload', signal: AbortSignal.timeout(20000) });
    await answer.arrayBuffer();
    return { isThere: answer.ok, made: Date.parse(answer.headers.get('last-modified') ?? '') };
}

// The whole site is built again for each change, so a page made before this one was saved is an old one, also when the change of
// another text made it. A host that does not say when it was made is taken at its word.
export async function isOnWeb({ kind, sent }, { state, link, savedAt = sent.at }) {
    const isNew = ({ made }) => !(made < Date.parse(savedAt));
    const address = link ?? sent.link;
    const post = address && load(address).then(answer => (state === 'retirado' ? !answer.isThere : answer.isThere && isNew(answer)));
    // A site may have a section without a page of its own.
    const around = Array.from(new Set([...homes, ...lists[kind] ?? []]), url => load(url).then(answer => !answer.isThere || isNew(answer)));
    // The list of this page is one more that has changed.
    const own = load(location.pathname).then(() => true);
    return (await Promise.all([post ?? true, own, ...around]).catch(() => [false])).every(Boolean);
}
