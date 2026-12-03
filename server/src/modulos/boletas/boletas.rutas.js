// Boletas mensuales: generación por el administrador y consulta por cliente (administrador y técnico).
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import { validar } from '../../middlewares/validar.js';
import { esquemaGenerarBoletas, esquemaFiltroBoletas } from '../pagos/pagos.esquemas.js';
import * as c from './boletas.controlador.js';

const r = Router();
r.use(autenticar);
r.post('/generar', autorizar('administrador'), validar(esquemaGenerarBoletas), c.generar);
r.get('/', autorizar('administrador', 'tecnico'), validar(esquemaFiltroBoletas, 'query'), c.listar);
export default r;
