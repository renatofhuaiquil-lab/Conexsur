// SQL de planes. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';

export const listarActivos = async () =>
  (
    await consultar(
      `SELECT id, nombre, velocidad_mbps AS "velocidadMbps", precio_clp AS "precioClp"
       FROM planes WHERE activo ORDER BY precio_clp`,
    )
  ).rows;
