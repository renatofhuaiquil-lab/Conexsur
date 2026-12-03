// Portal del cliente: plan y estado del servicio (HU-12), boletas (HU-13) y estado de sus pagos.
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import * as c from './portal.controlador.js';

const r = Router();
r.use(autenticar, autorizar('cliente'));
r.get('/inicio', c.inicio);
r.get('/boletas', c.boletas);
export default r;
