// Acceso a datos de pagos y comprobantes. Todas las consultas son parametrizadas.
import { pool } from '../../db/pool.js';
import { ZONA_HORARIA } from '../../config/agenda.js';
import { desplazamiento } from '../../utilidades/paginacion.js';

const SELECT_PAGO = `
  SELECT p.id, 'PG-' || lpad(p.folio::text, 5, '0') AS codigo, p.metodo, p.estado, p.monto_clp AS "montoClp",
         p.fecha_pago::text AS "fechaPago", p.nro_operacion AS "nroOperacion", p.banco_origen AS "bancoOrigen",
         p.folio_recibo AS "folioRecibo", (p.comprobante_id IS NOT NULL) AS "tieneComprobante", p.motivo,
         p.revisado_en AS "revisadoEn", p.creado_en AS "creadoEn",
         c.id AS "clienteId", c.nombre AS "clienteNombre", c.rut AS "clienteRut",
         reg.nombre AS "registradoPor", rev.nombre AS "revisadoPor",
         COALESCE((SELECT json_agg(json_build_object(
                     'id', b.id, 'codigo', 'CNX-' || lpad(b.numero::text, 6, '0'),
                     'periodo', to_char(b.periodo, 'YYYY-MM-DD'), 'montoClp', pb.monto_clp) ORDER BY b.periodo)
                    FROM pago_boletas pb JOIN boletas b ON b.id = pb.boleta_id WHERE pb.pago_id = p.id), '[]'::json) AS boletas
    FROM pagos p
    JOIN clientes c   ON c.id = p.cliente_id
    JOIN usuarios reg ON reg.id = p.registrado_por
    LEFT JOIN usuarios rev ON rev.id = p.revisado_por`;

function armarFiltros({ estado, metodo, clienteId } = {}) {
  const filtros = [];
  const params = [];
  if (estado) {
    params.push(estado);
    filtros.push(`p.estado = $${params.length}`);
  }
  if (metodo) {
    params.push(metodo);
    filtros.push(`p.metodo = $${params.length}`);
  }
  if (clienteId) {
    params.push(clienteId);
    filtros.push(`p.cliente_id = $${params.length}`);
  }
  return { donde: filtros.length ? `WHERE ${filtros.join(' AND ')}` : '', params };
}

/** Sin paginación explícita devuelve hasta 200 pagos (uso interno, p. ej. los pagos de un cliente). */
export async function listar(filtros = {}, ej = pool) {
  const { donde, params } = armarFiltros(filtros);
  const paginado = filtros.pagina && filtros.porPagina;
  const limite = paginado ? `LIMIT $${params.length + 1} OFFSET $${params.length + 2}` : 'LIMIT 200';
  if (paginado) params.push(filtros.porPagina, desplazamiento(filtros));
  return (await ej.query(`${SELECT_PAGO} ${donde} ORDER BY p.creado_en DESC, p.id ${limite}`, params)).rows;
}

export async function contar(filtros = {}, ej = pool) {
  const { donde, params } = armarFiltros(filtros);
  return (await ej.query(`SELECT count(*)::int AS n FROM pagos p ${donde}`, params)).rows[0].n;
}

export const buscar = async (id, ej = pool) => (await ej.query(`${SELECT_PAGO} WHERE p.id = $1`, [id])).rows[0] ?? null;

/** Bloquea el pago para cambiarle el estado sin que otro proceso lo modifique a la vez. */
export const bloquear = async (ej, id) =>
  (await ej.query(`SELECT id, estado, metodo, cliente_id AS "clienteId" FROM pagos WHERE id = $1 FOR UPDATE`, [id])).rows[0] ?? null;

export const fechasLimite = async (ej, diasMaximo) =>
  (
    await ej.query(`SELECT (now() AT TIME ZONE $1)::date::text AS hoy, ((now() AT TIME ZONE $1)::date - $2::int)::text AS minimo`, [
      ZONA_HORARIA,
      diasMaximo,
    ])
  ).rows[0];

export const clienteDeUsuario = async (ej, usuarioId) =>
  (await ej.query('SELECT id FROM clientes WHERE usuario_id = $1', [usuarioId])).rows[0] ?? null;

export const clientePorId = async (ej, id) => (await ej.query('SELECT id FROM clientes WHERE id = $1', [id])).rows[0] ?? null;

/** Boletas del cliente, bloqueadas hasta el final de la transacción. */
export const boletasDeCliente = async (ej, ids, clienteId) =>
  (
    await ej.query(
      `SELECT id, estado, monto_clp AS "montoClp", 'CNX-' || lpad(numero::text, 6, '0') AS codigo
       FROM boletas WHERE id = ANY($1::uuid[]) AND cliente_id = $2 ORDER BY periodo FOR UPDATE`,
      [ids, clienteId],
    )
  ).rows;

export const maximoRechazos = async (ej, ids) =>
  (
    await ej.query(
      `SELECT COALESCE(max(n), 0)::int AS n FROM (
       SELECT count(*) AS n FROM pago_boletas pb JOIN pagos p ON p.id = pb.pago_id
        WHERE pb.boleta_id = ANY($1::uuid[]) AND p.estado = 'rechazado' GROUP BY pb.boleta_id) t`,
      [ids],
    )
  ).rows[0].n;

export const insertarComprobante = async (ej, { usuarioId, tipo, hash, contenido }) =>
  (
    await ej.query(
      `INSERT INTO comprobantes (subido_por, tipo, tamano_bytes, hash_sha256, contenido)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, tipo, tamano_bytes AS "tamanoBytes"`,
      [usuarioId, tipo, contenido.length, hash, contenido],
    )
  ).rows[0];

export const comprobanteDisponible = async (ej, id, usuarioId) => {
  const {
    rows: [c],
  } = await ej.query('SELECT id, hash_sha256 AS hash, subido_por AS "subidoPor" FROM comprobantes WHERE id = $1', [id]);
  if (!c || c.subidoPor !== usuarioId) return null;
  const { rowCount } = await ej.query('SELECT 1 FROM pagos WHERE comprobante_id = $1', [id]);
  return { ...c, usado: rowCount > 0 };
};

export const insertarPago = async (ej, d) =>
  (
    await ej.query(
      `INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, folio_recibo,
                        comprobante_id, comprobante_hash, registrado_por, revisado_por, revisado_en)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, CASE WHEN $12::uuid IS NULL THEN NULL ELSE now() END)
     RETURNING id`,
      [
        d.clienteId,
        d.metodo,
        d.estado,
        d.montoClp,
        d.fechaPago,
        d.nroOperacion ?? null,
        d.bancoOrigen ?? null,
        d.folioRecibo ?? null,
        d.comprobanteId ?? null,
        d.comprobanteHash ?? null,
        d.registradoPor,
        d.revisadoPor ?? null,
      ],
    )
  ).rows[0];

export const insertarPagoBoletas = async (ej, pagoId, boletas) => {
  for (const b of boletas) {
    await ej.query('INSERT INTO pago_boletas (pago_id, boleta_id, monto_clp) VALUES ($1, $2, $3)', [pagoId, b.id, b.montoClp]);
  }
};

export const cambiarEstado = async (ej, id, estado, revisorId, motivo) =>
  ej.query('UPDATE pagos SET estado = $2, revisado_por = $3, revisado_en = now(), motivo = $4 WHERE id = $1', [
    id,
    estado,
    revisorId,
    motivo ?? null,
  ]);

export const marcarBoletasPagadas = async (ej, pagoId) =>
  ej.query(`UPDATE boletas b SET estado = 'pagada' FROM pago_boletas pb WHERE pb.pago_id = $1 AND pb.boleta_id = b.id`, [pagoId]);

/** Si se anula un pago aprobado, las boletas vuelven a quedar por cobrar (vencidas si ya pasó la fecha). */
export const reabrirBoletas = async (ej, pagoId) =>
  ej.query(
    `UPDATE boletas b SET estado = CASE WHEN b.vencimiento < (now() AT TIME ZONE $2)::date THEN 'vencida' ELSE 'pendiente' END::estado_boleta
       FROM pago_boletas pb WHERE pb.pago_id = $1 AND pb.boleta_id = b.id`,
    [pagoId, ZONA_HORARIA],
  );

export const clienteSinDeuda = async (ej, clienteId) =>
  (await ej.query(`SELECT count(*)::int AS n FROM boletas WHERE cliente_id = $1 AND estado <> 'pagada'`, [clienteId])).rows[0].n === 0;

export const estadoServicio = async (ej, clienteId) =>
  (await ej.query('SELECT estado_servicio AS estado FROM clientes WHERE id = $1', [clienteId])).rows[0]?.estado;

export const datosComprobante = async (ej, pagoId) =>
  (
    await ej.query(
      `SELECT cm.tipo, cm.contenido, p.registrado_por AS "registradoPor", c.usuario_id AS "clienteUsuarioId"
       FROM pagos p JOIN comprobantes cm ON cm.id = p.comprobante_id JOIN clientes c ON c.id = p.cliente_id
      WHERE p.id = $1`,
      [pagoId],
    )
  ).rows[0] ?? null;
