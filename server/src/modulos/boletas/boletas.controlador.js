import * as servicio from './boletas.servicio.js';

export const generar = async (req, res) => res.status(201).json(await servicio.generarBoletas(req.body.periodo, req.usuario.id));

export const listar = async (req, res) =>
  res.json({ boletas: await servicio.listarBoletasDeCliente(req.query.clienteId, req.query.estado) });
