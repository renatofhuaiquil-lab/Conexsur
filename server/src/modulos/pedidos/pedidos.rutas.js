// Pedidos: el cliente los crea y consulta; el administrador los atiende.
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import { validar } from '../../middlewares/validar.js';
import { esquemaCambiarEstado, esquemaCrearPedido, esquemaFiltroPedidos, esquemaIdParam } from './pedidos.esquemas.js';
import * as servicio from './pedidos.servicio.js';

const r = Router();
r.use(autenticar);

// ----- Cliente -----
r.post('/', autorizar('cliente'), validar(esquemaCrearPedido), async (req, res) =>
  res.status(201).json({ pedido: await servicio.crearPedido(req.usuario, req.body) }),
);
r.get('/mios', autorizar('cliente'), async (req, res) => res.json({ pedidos: await servicio.misPedidos(req.usuario.id) }));
r.patch('/:id/cancelar', autorizar('cliente'), validar(esquemaIdParam, 'params'), async (req, res) =>
  res.json({ pedido: await servicio.cancelarPropio(req.usuario, req.params.id) }),
);

// ----- Administrador -----
r.get('/', autorizar('administrador'), validar(esquemaFiltroPedidos, 'query'), async (req, res) =>
  res.json(await servicio.listarPedidos(req.query)),
);
r.patch('/:id/estado', autorizar('administrador'), validar(esquemaIdParam, 'params'), validar(esquemaCambiarEstado), async (req, res) =>
  res.json({ pedido: await servicio.cambiarEstado(req.usuario, req.params.id, req.body) }),
);
export default r;
