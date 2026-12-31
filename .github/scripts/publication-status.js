const HOW_TO_EDIT = 'Edita este formulario (menú **···** arriba a la derecha, **Edit**) y guarda: se vuelve a intentar solo. No abras otro formulario.';

// The author's page reads the mark, the reason in the first line of an `error` and the link of a `publicado`: `answer` in
// static/js/escribir/texts.js.
const mark = state => `\n\n<!-- estado: ${state} -->`;

function receivedStatus({ edited }) {
  return (edited
    ? 'Cambios recibidos. Actualizando la web, tarda unos 2 minutos. Te aviso aquí cuando esté.'
    : 'Recibido. Publicando en la web, tarda unos 2 minutos. Te aviso aquí con el enlace.') + mark('recibido');
}

function failureStatus({ formError, runUrl }) {
  if (formError) return `No se ha publicado: ${formError}\n\n${HOW_TO_EDIT}${mark('error')}`;
  return `No se ha publicado por un error al generar la web. Si usaste bloques \`{% ... %}\`, comprueba que cada uno está cerrado.\n\n${HOW_TO_EDIT}\n\n[Detalles técnicos](${runUrl})${mark('fallo')}`;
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
    body: `Contenido publicado: [ver la página](${pageUrl}).\n\nPara cambiarlo, edita este formulario y guarda.\n\n[Detalles de la publicación](${runUrl})${mark('publicado')}`,
  };
}
module.exports = { publicationStatus, receivedStatus, failureStatus };
