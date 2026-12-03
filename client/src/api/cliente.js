// Capa única de acceso a la API. Centraliza cookies (credentials) y el formato de errores.
export class ErrorApi extends Error {
  constructor(estado, mensaje, detalle) {
    super(mensaje);
    this.estado = estado;
    this.detalle = detalle;
  }
}

async function leer(res) {
  if (res.status === 204) return null;
  const datos = await res.json().catch(() => null);
  if (!res.ok) throw new ErrorApi(res.status, datos?.error?.mensaje ?? 'Error inesperado.', datos?.error?.detalle);
  return datos;
}

async function pedir(metodo, ruta, cuerpo) {
  return leer(
    await fetch(`/api${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    }),
  );
}

/** Sube un archivo (comprobante) en binario; el tipo del archivo va en Content-Type. */
async function subir(ruta, archivo) {
  return leer(
    await fetch(`/api${ruta}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': archivo.type }, body: archivo }),
  );
}

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo) => pedir('POST', ruta, cuerpo ?? {}),
  patch: (ruta, cuerpo) => pedir('PATCH', ruta, cuerpo),
  subir,
};
