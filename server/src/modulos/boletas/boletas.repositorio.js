// SQL de boletas. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';
import { ZONA_HORARIA } from '../../config/agenda.js';

/** Último periodo (primer día del mes siguiente) hasta el que se puede facturar. */
export const periodoMaximo = async () =>
  (
    await consultar(`SELECT to_char(date_trunc('month', now() AT TIME ZONE $1) + interval '1 month', 'YYYY-MM-DD') AS maximo`, [
      ZONA_HORARIA,
    ])
  ).rows[0].maximo;

/** Crea una boleta por cada cliente activo con plan; no duplica las que ya existen. Recibe el ejecutor de la transacción. */
export const insertarDelPeriodo = async (ejecutor, periodo, diaVencimiento) =>
  (
    await ejecutor.query(
      `INSERT INTO boletas (cliente_id, periodo, monto_clp, vencimiento)
     SELECT c.id, $1::date, p.precio_clp, $1::date + ($2::int - 1)
       FROM clientes c JOIN planes p ON p.id = c.plan_id
      WHERE c.estado_servicio = 'activo'
     ON CONFLICT (cliente_id, periodo) DO NOTHING`,
      [periodo, diaVencimiento],
    )
  ).rowCount;

export const contarActivos = async (ejecutor) =>
  (
    await ejecutor.query(
      `SELECT count(*) FILTER (WHERE plan_id IS NOT NULL)::int AS elegibles,
            count(*) FILTER (WHERE plan_id IS NULL)::int AS "sinPlan"
       FROM clientes WHERE estado_servicio = 'activo'`,
    )
  ).rows[0];

export const listarDeCliente = async (clienteId, estado, limite = 24) => {
  const params = [clienteId];
  if (estado) params.push(estado);
  params.push(limite);
  return (
    await consultar(
      `SELECT id, 'CNX-' || lpad(numero::text, 6, '0') AS codigo, to_char(periodo, 'YYYY-MM-DD') AS periodo,
            monto_clp AS "montoClp", to_char(vencimiento, 'YYYY-MM-DD') AS vencimiento, estado
       FROM boletas WHERE cliente_id = $1 ${estado ? 'AND estado = $2' : ''} ORDER BY periodo DESC LIMIT $${params.length}`,
      params,
    )
  ).rows;
};
