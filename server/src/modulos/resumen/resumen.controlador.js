import * as servicio from './resumen.servicio.js';

export const obtener = async (_req, res) => res.json(await servicio.obtenerResumen());
