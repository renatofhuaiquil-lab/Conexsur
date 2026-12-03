// Catálogo de equipos y servicios con promociones. El administrador lo mantiene; el cliente solo ve lo activo.
import { enTransaccion } from '../../db/pool.js';
import { ErrorApp, conflicto, noEncontrado } from '../../utilidades/errores.js';
import { registrarAuditoria } from '../../utilidades/auditoria.js';
import { MENSAJE_PROMOCION, promocionCoherente } from './productos.esquemas.js';
import * as repo from './productos.repositorio.js';

export const listarProductos = (usuario) => repo.listar({ soloActivos: usuario.rol !== 'administrador' });

function traducirError(error) {
  if (error.code === '23505') return conflicto('Ya existe un producto con ese nombre.');
  if (error.code === '23514') return new ErrorApp(400, 'Los datos del producto no cumplen las reglas del catálogo.', 'VALIDACION');
  return error;
}

export async function crearProducto(usuario, datos) {
  try {
    return await enTransaccion(async (tx) => {
      const id = await repo.crear(tx, datos);
      await registrarAuditoria({ usuarioId: usuario.id, accion: 'producto.crear', entidad: 'producto', entidadId: id }, tx);
      return repo.buscarPorId(tx, id);
    });
  } catch (error) {
    throw traducirError(error);
  }
}

export async function editarProducto(usuario, id, cambios) {
  try {
    return await enTransaccion(async (tx) => {
      const actual = await repo.buscarPorId(tx, id);
      if (!actual) throw noEncontrado('Producto no encontrado.');
      const nuevo = { ...actual, ...cambios };
      // Si se quita el precio de promoción sin indicar el texto (o al revés), se entiende que se quita la promoción completa.
      if ('precioPromocionClp' in cambios && cambios.precioPromocionClp == null && !('promocionTexto' in cambios))
        nuevo.promocionTexto = null;
      if ('promocionTexto' in cambios && cambios.promocionTexto == null && !('precioPromocionClp' in cambios))
        nuevo.precioPromocionClp = null;
      if (!promocionCoherente(nuevo)) throw new ErrorApp(400, MENSAJE_PROMOCION, 'VALIDACION');
      await repo.actualizar(tx, id, nuevo);
      await registrarAuditoria(
        { usuarioId: usuario.id, accion: 'producto.editar', entidad: 'producto', entidadId: id, detalle: { campos: Object.keys(cambios) } },
        tx,
      );
      return repo.buscarPorId(tx, id);
    });
  } catch (error) {
    throw traducirError(error);
  }
}
