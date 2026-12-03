// Reglas de negocio de las boletas mensuales.
import { enTransaccion } from '../../db/pool.js';
import { DIA_VENCIMIENTO } from '../../config/pagos.js';
import { ErrorApp } from '../../utilidades/errores.js';
import { registrarAuditoria } from '../../utilidades/auditoria.js';
import * as repo from './boletas.repositorio.js';

/**
 * Genera las boletas de un mes: una por cliente con servicio activo y plan asignado.
 * Es idempotente: si ya existe la boleta del cliente para ese periodo, no la duplica.
 * Los clientes con el servicio cortado no se facturan.
 */
export async function generarBoletas(mes, usuarioId) {
  const periodo = `${mes}-01`;
  if (periodo > (await repo.periodoMaximo())) {
    throw new ErrorApp(400, 'Solo se pueden generar boletas hasta el mes siguiente.', 'VALIDACION');
  }
  return enTransaccion(async (tx) => {
    const creadas = await repo.insertarDelPeriodo(tx, periodo, DIA_VENCIMIENTO);
    const totales = await repo.contarActivos(tx);
    await registrarAuditoria({ usuarioId, accion: 'boleta.generar', entidad: 'boleta', entidadId: periodo, detalle: { creadas } }, tx);
    return { periodo: mes, creadas, yaExistian: totales.elegibles - creadas, clientesSinPlan: totales.sinPlan };
  });
}

export const listarBoletasDeCliente = (clienteId, estado) => repo.listarDeCliente(clienteId, estado);
