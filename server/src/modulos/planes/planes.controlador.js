import * as servicio from './planes.servicio.js';

export const listar = async (_req, res) => res.json({ planes: await servicio.listarPlanes() });
