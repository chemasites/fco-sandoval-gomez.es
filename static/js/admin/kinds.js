// The kinds of text of this site, from folio.json, and whom the author tells when something fails.
const { kinds, support } = JSON.parse(document.getElementById('desk-folio').textContent);
export const KINDS = Object.fromEntries(kinds.map(({ id, ...kind }) => [id, kind]));
export const SUPPORT = support;
