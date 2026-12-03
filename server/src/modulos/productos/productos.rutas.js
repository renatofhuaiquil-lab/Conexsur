// Catálogo de productos: el cliente y el administrador lo consultan; solo el administrador lo modifica.
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import { validar } from '../../middlewares/validar.js';
import { esquemaCrearProducto, esquemaEditarProducto, esquemaIdParam } from './productos.esquemas.js';
import * as servicio from './productos.servicio.js';

const r = Router();
r.use(autenticar);
r.get('/', autorizar('cliente', 'administrador'), async (req, res) => res.json({ productos: await servicio.listarProductos(req.usuario) }));
r.post('/', autorizar('administrador'), validar(esquemaCrearProducto), async (req, res) =>
  res.status(201).json({ producto: await servicio.crearProducto(req.usuario, req.body) }),
);
r.patch('/:id', autorizar('administrador'), validar(esquemaIdParam, 'params'), validar(esquemaEditarProducto), async (req, res) =>
  res.json({ producto: await servicio.editarProducto(req.usuario, req.params.id, req.body) }),
);
export default r;
