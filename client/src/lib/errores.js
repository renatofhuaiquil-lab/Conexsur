// Mensaje legible para un error de la API, con el detalle de los campos inválidos cuando existe.
export function mensajeError(e) {
  return e.detalle?.length ? e.detalle.map((d) => `${d.campo ? `${d.campo}: ` : ''}${d.mensaje}`).join(' · ') : e.message;
}
