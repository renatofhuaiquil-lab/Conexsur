// Reglas de negocio de los pagos manuales: transferencia con comprobante y efectivo.
//
//  Transferencia: la reporta el cliente -> queda "en_revision" -> el administrador compara con la cartola del banco.
//  Efectivo: solo se recibe con el técnico o el administrador en el domicilio. Lo registra quien lo recibe con el folio
//            del recibo en papel. Si lo recibe el administrador queda aprobado; si es un técnico queda "por_rendir"
//            hasta que el administrador confirme que recibió el dinero.
//  Un pago nunca se borra: se rechaza, se anula o se marca como fraude, y todo queda en la auditoría.
import { createHash } from 'node:crypto';
import { enTransaccion, pool } from '../../db/pool.js';
import { env } from '../../config/env.js';
import { DIAS_MAX_ANTIGUEDAD_PAGO, MAX_RECHAZOS_POR_BOLETA, TIPOS_COMPROBANTE } from '../../config/pagos.js';
import { ErrorApp, conflicto, noEncontrado, prohibido } from '../../utilidades/errores.js';
import { registrarAuditoria } from '../../utilidades/auditoria.js';
import { metadatos } from '../../utilidades/paginacion.js';
import { actualizarEstado as actualizarEstadoServicio } from '../clientes/clientes.repositorio.js';
import * as repo from './pagos.repositorio.js';

const invalido = (m) => new ErrorApp(400, m, 'VALIDACION');
const pesos = (n) => `$${n.toLocaleString('es-CL')}`;

const FIRMAS = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'application/pdf': [0x25, 0x50, 0x44, 0x46],
};

const MENSAJES_UNICOS = {
  uq_pagos_operacion: 'Ese número de operación ya está registrado en otro pago.',
  uq_pagos_comprobante: 'Ese comprobante ya fue utilizado en otro pago.',
  uq_pagos_folio_recibo: 'Ese folio de recibo ya fue utilizado.',
  uq_boleta_pago_vigente: 'Alguna de las boletas ya tiene un pago en revisión o aprobado.',
};

function traducir(error) {
  if (error.code === '23505' && MENSAJES_UNICOS[error.constraint]) return conflicto(MENSAJES_UNICOS[error.constraint]);
  return error;
}

// ---------- Datos para el cliente ----------

export function instrucciones() {
  return {
    cuenta: {
      banco: env.TRANSFERENCIA_BANCO,
      tipoCuenta: env.TRANSFERENCIA_TIPO_CUENTA,
      numero: env.TRANSFERENCIA_NUMERO,
      titular: env.TRANSFERENCIA_TITULAR,
      rut: env.TRANSFERENCIA_RUT,
      correo: env.TRANSFERENCIA_CORREO,
    },
    reglas: [
      'Transfiere el monto exacto de la boleta (o la suma de las boletas que pagas).',
      'En el comentario o glosa de la transferencia escribe el código de la boleta (por ejemplo CNX-000123).',
      'Luego sube aquí la captura o el PDF del comprobante e ingresa el número de operación.',
      'CONEXSUR confirma el pago contra la cartola del banco. Un comprobante que no corresponde se rechaza.',
    ],
  };
}

export async function misPagos(usuarioId) {
  const cliente = await repo.clienteDeUsuario(pool, usuarioId);
  if (!cliente) throw prohibido('Tu cuenta no está asociada a un cliente.');
  const pagos = await repo.listar({ clienteId: cliente.id });
  // El cliente no necesita saber quién revisó su pago.
  return pagos.map(({ registradoPor, revisadoPor, clienteRut, ...resto }) => resto);
}

// ---------- Comprobantes ----------

export async function subirComprobante({ usuarioId, tipo, contenido }) {
  if (!TIPOS_COMPROBANTE.includes(tipo) || !Buffer.isBuffer(contenido) || contenido.length === 0) {
    throw new ErrorApp(415, 'Sube una imagen JPG, PNG o un PDF de hasta 5 MB.', 'TIPO_NO_PERMITIDO');
  }
  // El tipo declarado debe coincidir con el contenido real del archivo.
  const firma = FIRMAS[tipo];
  if (!firma.every((byte, i) => contenido[i] === byte)) {
    throw new ErrorApp(415, 'El archivo no corresponde al tipo indicado.', 'TIPO_NO_PERMITIDO');
  }
  const hash = createHash('sha256').update(contenido).digest('hex');
  const comprobante = await repo.insertarComprobante(pool, { usuarioId, tipo, hash, contenido });
  await registrarAuditoria({
    usuarioId,
    accion: 'comprobante.subir',
    entidad: 'comprobante',
    entidadId: comprobante.id,
    detalle: { tipo, bytes: contenido.length },
  });
  return comprobante;
}

export async function obtenerComprobante(pagoId, usuario) {
  const c = await repo.datosComprobante(pool, pagoId);
  if (!c) throw noEncontrado('El pago no tiene comprobante.');
  const autorizado = usuario.rol === 'administrador' || [c.registradoPor, c.clienteUsuarioId].includes(usuario.id);
  if (!autorizado) throw prohibido();
  return c;
}

// ---------- Utilidades internas ----------

async function validarFecha(ej, fecha) {
  const { hoy, minimo } = await repo.fechasLimite(ej, DIAS_MAX_ANTIGUEDAD_PAGO);
  if (fecha > hoy) throw invalido('La fecha del pago no puede ser futura.');
  if (fecha < minimo) throw invalido(`La fecha del pago no puede tener más de ${DIAS_MAX_ANTIGUEDAD_PAGO} días.`);
}

/** Verifica que las boletas sean del cliente, estén por cobrar y sumen exactamente el monto indicado. */
async function cargarBoletas(ej, clienteId, boletaIds, montoClp) {
  const boletas = await repo.boletasDeCliente(ej, boletaIds, clienteId);
  if (boletas.length !== boletaIds.length) throw noEncontrado('Alguna boleta no existe o no pertenece al cliente.');
  if (boletas.some((b) => b.estado === 'pagada')) throw conflicto('Alguna de las boletas ya está pagada.');
  const total = boletas.reduce((suma, b) => suma + b.montoClp, 0);
  if (total !== montoClp) throw invalido(`El monto debe ser exactamente ${pesos(total)}.`);
  return boletas;
}

async function comprobanteUsable(ej, comprobanteId, usuarioId) {
  const c = await repo.comprobanteDisponible(ej, comprobanteId, usuarioId);
  if (!c) throw noEncontrado('El comprobante no existe o lo subió otra persona.');
  if (c.usado) throw conflicto('Ese comprobante ya se usó en otro pago.');
  return c;
}

// ---------- Transferencia (la reporta el cliente) ----------

export async function reportarTransferencia(usuario, datos) {
  try {
    return await enTransaccion(async (tx) => {
      const cliente = await repo.clienteDeUsuario(tx, usuario.id);
      if (!cliente) throw prohibido('Tu cuenta no está asociada a un cliente.');
      await validarFecha(tx, datos.fechaPago);
      const boletas = await cargarBoletas(tx, cliente.id, datos.boletaIds, datos.montoClp);
      if ((await repo.maximoRechazos(tx, datos.boletaIds)) >= MAX_RECHAZOS_POR_BOLETA) {
        throw conflicto('Esta boleta superó el máximo de intentos. Contacta a CONEXSUR.');
      }
      const comprobante = await comprobanteUsable(tx, datos.comprobanteId, usuario.id);
      const { id } = await repo.insertarPago(tx, {
        clienteId: cliente.id,
        metodo: 'transferencia',
        estado: 'en_revision',
        montoClp: datos.montoClp,
        fechaPago: datos.fechaPago,
        nroOperacion: datos.nroOperacion,
        bancoOrigen: datos.bancoOrigen,
        comprobanteId: comprobante.id,
        comprobanteHash: comprobante.hash,
        registradoPor: usuario.id,
      });
      await repo.insertarPagoBoletas(tx, id, boletas);
      await registrarAuditoria(
        {
          usuarioId: usuario.id,
          accion: 'pago.reportar_transferencia',
          entidad: 'pago',
          entidadId: id,
          detalle: { montoClp: datos.montoClp, boletas: boletas.map((b) => b.codigo) },
        },
        tx,
      );
      return repo.buscar(id, tx);
    });
  } catch (error) {
    throw traducir(error);
  }
}

// ---------- Efectivo (lo registra quien lo recibe, en el domicilio) ----------

export async function registrarEfectivo(usuario, datos) {
  try {
    return await enTransaccion(async (tx) => {
      if (!(await repo.clientePorId(tx, datos.clienteId))) throw noEncontrado('Cliente no encontrado.');
      const fechaPago = datos.fechaPago ?? (await repo.fechasLimite(tx, DIAS_MAX_ANTIGUEDAD_PAGO)).hoy;
      await validarFecha(tx, fechaPago);
      const boletas = await cargarBoletas(tx, datos.clienteId, datos.boletaIds, datos.montoClp);
      const comprobante = datos.comprobanteId ? await comprobanteUsable(tx, datos.comprobanteId, usuario.id) : null;
      const directo = usuario.rol === 'administrador'; // el administrador confirma al recibirlo; el técnico debe rendirlo
      const { id } = await repo.insertarPago(tx, {
        clienteId: datos.clienteId,
        metodo: 'efectivo',
        estado: directo ? 'aprobado' : 'por_rendir',
        montoClp: datos.montoClp,
        fechaPago,
        folioRecibo: datos.folioRecibo,
        comprobanteId: comprobante?.id,
        comprobanteHash: comprobante?.hash,
        registradoPor: usuario.id,
        revisadoPor: directo ? usuario.id : null,
      });
      await repo.insertarPagoBoletas(tx, id, boletas);
      if (directo) await repo.marcarBoletasPagadas(tx, id);
      await registrarAuditoria(
        {
          usuarioId: usuario.id,
          accion: 'pago.registrar_efectivo',
          entidad: 'pago',
          entidadId: id,
          detalle: { montoClp: datos.montoClp, folioRecibo: datos.folioRecibo, estado: directo ? 'aprobado' : 'por_rendir' },
        },
        tx,
      );
      return repo.buscar(id, tx);
    });
  } catch (error) {
    throw traducir(error);
  }
}

// ---------- Revisión del administrador ----------

const ACCIONES = {
  aprobar: { desde: ['en_revision', 'por_rendir'], hacia: 'aprobado', conMotivo: false },
  rechazar: { desde: ['en_revision', 'por_rendir'], hacia: 'rechazado', conMotivo: true },
  anular: { desde: ['aprobado'], hacia: 'anulado', conMotivo: true },
  fraude: { desde: ['en_revision', 'aprobado'], hacia: 'fraude', conMotivo: true, soloTransferencia: true },
};

export async function resolverPago(usuario, id, accion, motivo) {
  const regla = ACCIONES[accion];
  return enTransaccion(async (tx) => {
    const pago = await repo.bloquear(tx, id);
    if (!pago) throw noEncontrado('Pago no encontrado.');
    if (!regla.desde.includes(pago.estado)) throw conflicto(`El pago está «${pago.estado}» y no admite esta acción.`);
    if (regla.soloTransferencia && pago.metodo !== 'transferencia') throw conflicto('El fraude solo se marca en pagos por transferencia.');

    await repo.cambiarEstado(tx, id, regla.hacia, usuario.id, regla.conMotivo ? motivo : null);
    const estabaAprobado = pago.estado === 'aprobado';
    if (regla.hacia === 'aprobado') await repo.marcarBoletasPagadas(tx, id);
    if (estabaAprobado && ['anulado', 'fraude'].includes(regla.hacia)) await repo.reabrirBoletas(tx, id);

    const resultado = { pago: null };
    if (regla.hacia === 'fraude') {
      // Comprobante falso: se corta el servicio y se debe enviar un técnico al domicilio.
      await actualizarEstadoServicio(tx, pago.clienteId, 'cortado', usuario.id);
      await registrarAuditoria(
        {
          usuarioId: usuario.id,
          accion: 'cliente.cambiar_estado',
          entidad: 'cliente',
          entidadId: pago.clienteId,
          detalle: { estado: 'cortado', origen: 'fraude', pagoId: id },
        },
        tx,
      );
      resultado.servicioCortado = true;
      resultado.visitaTecnicaRecomendada = true;
    }
    if (regla.hacia === 'aprobado') {
      // Si el cliente estaba cortado y ya no debe nada, se avisa al administrador para que reactive el servicio.
      resultado.sugerirReactivar =
        (await repo.estadoServicio(tx, pago.clienteId)) === 'cortado' && (await repo.clienteSinDeuda(tx, pago.clienteId));
    }
    await registrarAuditoria(
      {
        usuarioId: usuario.id,
        accion: `pago.${accion}`,
        entidad: 'pago',
        entidadId: id,
        detalle: { desde: pago.estado, hacia: regla.hacia, motivo: motivo ?? null },
      },
      tx,
    );
    resultado.pago = await repo.buscar(id, tx);
    return resultado;
  });
}

export async function listarPagos(filtros) {
  const [pagos, total] = await Promise.all([repo.listar(filtros), repo.contar(filtros)]);
  return { pagos, paginacion: metadatos(total, filtros) };
}

export async function obtenerPago(id) {
  const pago = await repo.buscar(id);
  if (!pago) throw noEncontrado('Pago no encontrado.');
  return pago;
}
