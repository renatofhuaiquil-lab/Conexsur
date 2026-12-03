// Reglas del portal del cliente: plan y estado del servicio (HU-12) y boletas (HU-13).
import { DIAS_ALERTA_VENCIMIENTO } from '../../config/agenda.js';
import { prohibido } from '../../utilidades/errores.js';
import * as repo from './portal.repositorio.js';

async function clienteActual(usuarioId) {
  const cliente = await repo.buscarClientePorUsuario(usuarioId);
  if (!cliente) throw prohibido('Tu cuenta no está asociada a un cliente.');
  return cliente;
}

export async function obtenerInicio(usuarioId) {
  const cliente = await clienteActual(usuarioId);
  const [boleta, visita] = await Promise.all([repo.boletaPendiente(cliente.id), repo.proximaVisita(cliente.id)]);
  return {
    cliente,
    boletaPendiente: boleta
      ? { ...boleta, alerta: boleta.diasRestantes <= DIAS_ALERTA_VENCIMIENTO, vencida: boleta.diasRestantes < 0 }
      : null,
    proximaVisita: visita,
  };
}

export async function obtenerBoletas(usuarioId) {
  const cliente = await clienteActual(usuarioId);
  const boletas = await repo.boletasRecientes(cliente.id);
  return {
    cliente: { planNombre: cliente.planNombre, planVelocidadMbps: cliente.planVelocidadMbps },
    boletas: boletas.map((b) => ({
      ...b,
      vencida: b.estado !== 'pagada' && b.diasRestantes < 0,
      alerta: b.estado !== 'pagada' && b.diasRestantes <= DIAS_ALERTA_VENCIMIENTO,
    })),
  };
}
