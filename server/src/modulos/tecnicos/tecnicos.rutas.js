// Lista de técnicos activos, usada al asignar visitas (HU-09).
import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import * as c from './tecnicos.controlador.js';

const r = Router();
r.get('/', autenticar, autorizar('administrador'), c.listar);
export default r;
