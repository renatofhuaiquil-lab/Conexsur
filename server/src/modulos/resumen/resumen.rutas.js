// Indicadores para el panel del administrador.
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import * as c from './resumen.controlador.js';

const r = Router();
r.get('/', autenticar, autorizar('administrador'), c.obtener);
export default r;
