// SQL de pedidos de productos y servicios. Todas las consultas son parametrizadas.
import { consultar } from '../../db/pool.js';
import { desplazamiento } from '../../utilidades/paginacion.js';

const SELECT_PEDIDO = `
  SELECT p.id, 'PD-' || lpad(p.numero::text, 5, '0') AS codigo, p.estado, p.total_clp AS "totalClp",
         p.direccion_entrega AS "direccionEntrega", p.comentario, p.nota_admin AS "notaAdmin",
         p.creado_en AS "creadoEn", p.confirmado_en AS "confirmadoEn", p.despachado_en AS "despachadoEn",
         p.entregado_en AS "entregadoEn", p.cancelado_en AS "canceladoEn",
         c.id AS "clienteId", c.nombre AS "clienteNombre", c.telefono AS "clienteTelefono",
         COALESCE((SELECT json_agg(json_build_object('productoId', i.producto_id, 'nombre', i.nombre,
                                                       'cantidad', i.cantidad, 'precioUnitarioClp', i.precio_unitario_clp)
                                   ORDER BY i.nombre)
                     FROM pedido_items i WHERE i.pedido_id = p.id), '[]'::json) AS items
    FROM pedidos p JOIN clientes c ON c.id = p.cliente_id`;

export const clienteDeUsuario = async (ejecutor, usuarioId) =>
  (await ejecutor.query('SELECT id, direccion, comuna FROM clientes WHERE usuario_id = $1', [usuarioId])).rows[0] ?? null;

export const contarSolicitadosDeCliente = async (ejecutor, clienteId) =>
  (await ejecutor.query(`SELECT count(*)::int AS n FROM pedidos WHERE cliente_id = $1 AND estado = 'solicitado'`, [clienteId])).rows[0].n;

export const insertar = async (ejecutor, { clienteId, direccionEntrega, comentario, totalClp }) =>
  (
    await ejecutor.query(
      `INSERT INTO pedidos (cliente_id, direccion_entrega, comentario, total_clp) VALUES ($1, $2, $3, $4) RETURNING id`,
      [clienteId, direccionEntrega, comentario ?? null, totalClp],
    )
  ).rows[0].id;

export const insertarItem = (ejecutor, pedidoId, { productoId, nombre, cantidad, precioUnitarioClp }) =>
  ejecutor.query(`INSERT INTO pedido_items (pedido_id, producto_id, nombre, cantidad, precio_unitario_clp) VALUES ($1, $2, $3, $4, $5)`, [
    pedidoId,
    productoId,
    nombre,
    cantidad,
    precioUnitarioClp,
  ]);

export const buscarPorId = async (ejecutor, id) => (await ejecutor.query(`${SELECT_PEDIDO} WHERE p.id = $1`, [id])).rows[0] ?? null;

export const bloquearPorId = async (ejecutor, id) =>
  (await ejecutor.query('SELECT id, estado, cliente_id AS "clienteId" FROM pedidos WHERE id = $1 FOR UPDATE', [id])).rows[0] ?? null;

export const listarDeCliente = async (clienteId) =>
  (await consultar(`${SELECT_PEDIDO} WHERE p.cliente_id = $1 ORDER BY p.creado_en DESC LIMIT 30`, [clienteId])).rows;

export const listarAdmin = async ({ estado, ...pag }) =>
  (
    await consultar(
      `${SELECT_PEDIDO} WHERE ($1::estado_pedido IS NULL OR p.estado = $1::estado_pedido) ORDER BY p.creado_en DESC LIMIT $2 OFFSET $3`,
      [estado ?? null, pag.porPagina, desplazamiento(pag)],
    )
  ).rows;

export const contarAdmin = async (estado) =>
  (
    await consultar(`SELECT count(*)::int AS n FROM pedidos WHERE ($1::estado_pedido IS NULL OR estado = $1::estado_pedido)`, [
      estado ?? null,
    ])
  ).rows[0].n;

/** Cambia el estado y deja la marca de fecha correspondiente. La base valida que la transición sea permitida. */
export const cambiarEstado = (ejecutor, id, { estado, nota, usuarioId }) =>
  ejecutor.query(
    `UPDATE pedidos SET estado = $2::estado_pedido, cambiado_por = $4,
            nota_admin = COALESCE($3, nota_admin),
            confirmado_en = CASE WHEN $2 = 'confirmado' THEN now() ELSE confirmado_en END,
            despachado_en = CASE WHEN $2 = 'despachado' THEN now() ELSE despachado_en END,
            entregado_en  = CASE WHEN $2 = 'entregado'  THEN now() ELSE entregado_en  END,
            cancelado_en  = CASE WHEN $2 = 'cancelado'  THEN now() ELSE cancelado_en  END
      WHERE id = $1`,
    [id, estado, nota ?? null, usuarioId],
  );
