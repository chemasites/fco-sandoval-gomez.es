// The author's page reads the mark, the reason in the first line of an `error` and the link of a `publicado`: `answer` in
// static/js/admin/texts.js.
const mark = state => `\n\n<!-- estado: ${state} -->`;

const TIME = 'Suele tardar cerca de un minuto.';
const receivedStatus = ({ edited }) => `${edited ? 'Cambios recibidos. Actualizando la web.' : 'Recibido. Publicando en la web.'} ${TIME}${mark('recibido')}`;
// Takes the place of the one before. A page from an older version still reads that it has arrived.
const uploadingStatus = ({ edited }) => `${receivedStatus({ edited })}\n<!-- paso: subiendo -->`;

function failureStatus({ formError, runUrl }) {
  if (formError) return `No se ha publicado: ${formError}${mark('error')}`;
  return `No se ha publicado por un error al generar la web.\n\n[Detalles técnicos](${runUrl})${mark('fallo')}`;
}

function publicationStatus({ deployed, withdrawn, pageUrl, runUrl }) {
  if (!deployed) return {
    state: 'open',
    body: `No se ha confirmado la publicación. El contenido guardado se conserva. [Revisa la ejecución](${runUrl}) y vuelve a ejecutarla cuando se haya corregido el error.${mark('fallo')}`,
  };
  if (withdrawn) return {
    state: 'closed',
    body: `Retirado de la web. El texto se conserva y se puede volver a publicar.\n\n[Detalles](${runUrl})${mark('retirado')}`,
  };
  return {
    state: 'closed',
    body: `Contenido publicado: [ver la página](${pageUrl}).\n\n[Detalles de la publicación](${runUrl})${mark('publicado')}`,
  };
}
// Nothing on the web changes, so there is no deploy to wait for.
const storedStatus = ({ verb }) => (verb === 'delete' ? `Borrador borrado.${mark('borrado')}` : `Guardado como borrador. No sale en la web.${mark('guardado')}`);

module.exports = { storedStatus, uploadingStatus, publicationStatus, receivedStatus, failureStatus };
