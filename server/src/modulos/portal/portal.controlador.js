import * as servicio from './portal.servicio.js';

export const inicio = async (req, res) => res.json(await servicio.obtenerInicio(req.usuario.id));

export const boletas = async (req, res) => res.json(await servicio.obtenerBoletas(req.usuario.id));
