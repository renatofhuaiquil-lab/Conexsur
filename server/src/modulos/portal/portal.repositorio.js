// SQL del portal del cliente. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';
import { ZONA_HORARIA } from '../../config/agenda.js';
import { MAX_RECHAZOS_POR_BOLETA } from '../../config/pagos.js';

const TZ = `'${ZONA_HORARIA}'`;

const SQL_BOLETA = `
  SELECT id, 'CNX-' || lpad(numero::text, 6, '0') AS codigo, to_char(periodo, 'YYYY-MM-DD') AS periodo,
         monto_clp AS "montoClp", to_char(vencimiento, 'YYYY-MM-DD') AS vencimiento,
         estado, (vencimiento - (now() AT TIME ZONE ${TZ})::date) AS "diasRestantes",
         (SELECT p.estado FROM pago_boletas pb JOIN pagos p ON p.id = pb.pago_id
           WHERE pb.boleta_id = boletas.id AND pb.vigente LIMIT 1) AS "pagoEstado",
         (SELECT count(*) FROM pago_boletas pb JOIN pagos p ON p.id = pb.pago_id
           WHERE pb.boleta_id = boletas.id AND p.estado = 'rechazado') >= ${MAX_RECHAZOS_POR_BOLETA} AS "bloqueada"
    FROM boletas`;

export const buscarClientePorUsuario = async (usuarioId) =>
  (
    await consultar(
      `SELECT c.id, c.nombre, c.estado_servicio AS "estadoServicio", c.direccion, c.comuna,
            p.nombre AS "planNombre", p.velocidad_mbps AS "planVelocidadMbps", p.precio_clp AS "planPrecioClp"
       FROM clientes c LEFT JOIN planes p ON p.id = c.plan_id WHERE c.usuario_id = $1`,
      [usuarioId],
    )
  ).rows[0] ?? null;

export const boletaPendiente = async (clienteId) =>
  (await consultar(`${SQL_BOLETA} WHERE cliente_id = $1 AND estado <> 'pagada' ORDER BY vencimiento LIMIT 1`, [clienteId])).rows[0] ?? null;

export const proximaVisita = async (clienteId) =>
  (
    await consultar(
      `SELECT 'VT-' || lpad(numero::text, 5, '0') AS codigo, tipo, estado,
            to_char(inicio AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS fecha, to_char(inicio AT TIME ZONE ${TZ}, 'HH24:MI') AS hora
       FROM visitas WHERE cliente_id = $1 AND estado IN ('solicitada','confirmada') AND inicio >= now() ORDER BY inicio LIMIT 1`,
      [clienteId],
    )
  ).rows[0] ?? null;

export const boletasRecientes = async (clienteId, limite = 12) =>
  (await consultar(`${SQL_BOLETA} WHERE cliente_id = $1 ORDER BY periodo DESC LIMIT $2`, [clienteId, limite])).rows;
