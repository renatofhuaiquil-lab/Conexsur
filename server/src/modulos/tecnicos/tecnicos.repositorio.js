// SQL de técnicos. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';

export const listarActivos = async () =>
  (await consultar(`SELECT id, nombre FROM usuarios WHERE rol = 'tecnico' AND activo ORDER BY nombre`)).rows;
