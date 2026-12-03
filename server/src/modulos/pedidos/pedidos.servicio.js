// Pedidos de productos y servicios: el cliente pide, el administrador confirma, despacha y entrega.
// No hay cobro en línea: el pago se coordina con CONEXSUR al despachar.
import { enTransaccion, pool } from '../../db/pool.js';
import { ErrorApp, conflicto, noEncontrado, prohibido } from '../../utilidades/errores.js';
import { registrarAuditoria } from '../../utilidades/auditoria.js';
import { metadatos } from '../../utilidades/paginacion.js';
import * as productos from '../productos/productos.repositorio.js';
import * as repo from './pedidos.repositorio.js';

const MAX_SOLICITADOS = 5; // pedidos sin atender por cliente: evita acumular solicitudes sin respuesta
const SIGUIENTES = { solicitado: ['confirmado', 'cancelado'], confirmado: ['despachado', 'cancelado'], despachado: ['entregado'] };

export async function crearPedido(usuario, { items, comentario }) {
  return enTransaccion(async (tx) => {
    const cliente = await repo.clienteDeUsuario(tx, usuario.id);
    if (!cliente) throw prohibido('Tu cuenta no está asociada a un cliente.');
    // Serializa los pedidos del mismo cliente para que el tope se respete aunque lleguen dos a la vez.
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`pedidos_${cliente.id}`]);
    if ((await repo.contarSolicitadosDeCliente(tx, cliente.id)) >= MAX_SOLICITADOS)
      throw conflicto(`Ya tienes ${MAX_SOLICITADOS} pedidos esperando respuesta. Espera a que CONEXSUR los atienda.`);

    const catalogo = new Map(
      (
        await productos.buscarPorIds(
          tx,
          items.map((i) => i.productoId),
        )
      ).map((p) => [p.id, p]),
    );
    const lineas = items.map((i) => ({ ...i, producto: catalogo.get(i.productoId) }));
    if (lineas.some((l) => !l.producto?.activo)) throw conflicto('Hay productos que ya no están disponibles. Actualiza el catálogo.');

    const totalClp = lineas.reduce((suma, l) => suma + l.producto.precioFinalClp * l.cantidad, 0);
    const id = await repo.insertar(tx, {
      clienteId: cliente.id,
      direccionEntrega: `${cliente.direccion}, ${cliente.comuna}`,
      comentario,
      totalClp,
    });
    for (const l of lineas)
      await repo.insertarItem(tx, id, {
        productoId: l.productoId,
        nombre: l.producto.nombre,
        cantidad: l.cantidad,
        precioUnitarioClp: l.producto.precioFinalClp,
      });
    await registrarAuditoria(
      { usuarioId: usuario.id, accion: 'pedido.crear', entidad: 'pedido', entidadId: id, detalle: { totalClp } },
      tx,
    );
    return repo.buscarPorId(tx, id);
  });
}

export async function misPedidos(usuarioId) {
  const cliente = await repo.clienteDeUsuario(pool, usuarioId);
  return cliente ? repo.listarDeCliente(cliente.id) : [];
}

/** El cliente solo puede cancelar un pedido que aún no fue confirmado. */
export async function cancelarPropio(usuario, id) {
  return enTransaccion(async (tx) => {
    const cliente = await repo.clienteDeUsuario(tx, usuario.id);
    const pedido = await repo.bloquearPorId(tx, id);
    if (!cliente || !pedido || pedido.clienteId !== cliente.id) throw noEncontrado('Pedido no encontrado.');
    if (pedido.estado !== 'solicitado') throw conflicto('El pedido ya fue atendido. Para cancelarlo, contacta a CONEXSUR.');
    await repo.cambiarEstado(tx, id, { estado: 'cancelado', nota: null, usuarioId: usuario.id });
    await registrarAuditoria(
      { usuarioId: usuario.id, accion: 'pedido.cancelar', entidad: 'pedido', entidadId: id, detalle: { por: 'cliente' } },
      tx,
    );
    return repo.buscarPorId(tx, id);
  });
}

export async function listarPedidos(filtro) {
  const [pedidos, total] = await Promise.all([repo.listarAdmin(filtro), repo.contarAdmin(filtro.estado)]);
  return { pedidos, paginacion: metadatos(total, filtro) };
}

export async function cambiarEstado(usuario, id, { estado, nota }) {
  return enTransaccion(async (tx) => {
    const pedido = await repo.bloquearPorId(tx, id);
    if (!pedido) throw noEncontrado('Pedido no encontrado.');
    if (!(SIGUIENTES[pedido.estado] ?? []).includes(estado))
      throw conflicto(`No se puede pasar el pedido de «${pedido.estado}» a «${estado}».`);
    if (estado === 'cancelado' && !nota) throw new ErrorApp(400, 'Indica el motivo de la cancelación.', 'VALIDACION');
    await repo.cambiarEstado(tx, id, { estado, nota, usuarioId: usuario.id });
    await registrarAuditoria(
      {
        usuarioId: usuario.id,
        accion: 'pedido.cambiar_estado',
        entidad: 'pedido',
        entidadId: id,
        detalle: { de: pedido.estado, a: estado },
      },
      tx,
    );
    return repo.buscarPorId(tx, id);
  });
}
