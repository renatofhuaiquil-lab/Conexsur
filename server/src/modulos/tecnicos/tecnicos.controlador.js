import * as servicio from './tecnicos.servicio.js';

export const listar = async (_req, res) => res.json({ tecnicos: await servicio.listarTecnicos() });
