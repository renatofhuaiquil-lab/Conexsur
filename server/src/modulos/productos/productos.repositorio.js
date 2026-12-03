// SQL del catálogo de productos. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';

const SELECT_PRODUCTO = `
  SELECT id, nombre, descripcion, tipo, precio_clp AS "precioClp", precio_promocion_clp AS "precioPromocionClp",
         promocion_texto AS "promocionTexto", COALESCE(precio_promocion_clp, precio_clp) AS "precioFinalClp", activo
    FROM productos`;

export const listar = async ({ soloActivos }) =>
  (await consultar(`${SELECT_PRODUCTO} ${soloActivos ? 'WHERE activo' : ''} ORDER BY tipo DESC, precio_clp, nombre`)).rows;

export const buscarPorId = async (ejecutor, id) => (await ejecutor.query(`${SELECT_PRODUCTO} WHERE id = $1`, [id])).rows[0] ?? null;

export const buscarPorIds = async (ejecutor, ids) => (await ejecutor.query(`${SELECT_PRODUCTO} WHERE id = ANY($1::uuid[])`, [ids])).rows;

export const crear = async (ejecutor, d) =>
  (
    await ejecutor.query(
      `INSERT INTO productos (nombre, descripcion, tipo, precio_clp, precio_promocion_clp, promocion_texto, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [d.nombre, d.descripcion, d.tipo, d.precioClp, d.precioPromocionClp ?? null, d.promocionTexto ?? null, d.activo ?? true],
    )
  ).rows[0].id;

export const actualizar = (ejecutor, id, d) =>
  ejecutor.query(
    `UPDATE productos SET nombre = $2, descripcion = $3, tipo = $4, precio_clp = $5, precio_promocion_clp = $6,
            promocion_texto = $7, activo = $8 WHERE id = $1`,
    [id, d.nombre, d.descripcion, d.tipo, d.precioClp, d.precioPromocionClp ?? null, d.promocionTexto ?? null, d.activo],
  );
