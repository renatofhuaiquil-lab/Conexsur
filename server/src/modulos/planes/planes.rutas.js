// Lista de planes activos (base del catálogo; la administración completa queda para HU-17).
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import * as c from './planes.controlador.js';

const r = Router();
r.get('/', autenticar, c.listar);
export default r;
