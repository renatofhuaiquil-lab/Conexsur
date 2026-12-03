import { z } from 'zod';
import { camposPagina } from '../../utilidades/paginacion.js';

const uuid = z.string().uuid('Identificador inválido.');

const fechaIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD.')
  .refine((f) => new Date(`${f}T00:00:00Z`).toISOString().slice(0, 10) === f, 'Fecha inválida.');

const boletaIds = z
  .array(uuid)
  .min(1, 'Elige al menos una boleta.')
  .max(12)
  .refine((ids) => new Set(ids).size === ids.length, 'Hay boletas repetidas.');

const montoClp = z.number().int('El monto debe ser un número entero.').positive().max(10_000_000);

export const esquemaIdParam = z.object({ id: uuid });

export const esquemaTransferencia = z.object({
  boletaIds,
  montoClp,
  nroOperacion: z
    .string()
    .trim()
    .min(4, 'Mínimo 4 caracteres.')
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, 'Solo letras, números y guiones.')
    .transform((s) => s.toUpperCase()),
  bancoOrigen: z.string().trim().min(2).max(40),
  fechaPago: fechaIso,
  comprobanteId: uuid,
});

export const esquemaEfectivo = z.object({
  clienteId: uuid,
  boletaIds,
  montoClp,
  folioRecibo: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Solo letras, números y guiones.')
    .transform((s) => s.toUpperCase()),
  fechaPago: fechaIso.optional(),
  comprobanteId: uuid.optional(),
});

export const esquemaMotivo = z.object({ motivo: z.string().trim().min(5, 'Explica el motivo (mínimo 5 caracteres).').max(300) });

export const esquemaFiltroPagos = z.object({
  estado: z.enum(['en_revision', 'por_rendir', 'aprobado', 'rechazado', 'anulado', 'fraude']).optional(),
  metodo: z.enum(['transferencia', 'efectivo']).optional(),
  clienteId: uuid.optional(),
  ...camposPagina,
});

export const esquemaGenerarBoletas = z.object({
  periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Usa el formato AAAA-MM.'),
});

export const esquemaFiltroBoletas = z.object({
  clienteId: uuid,
  estado: z.enum(['pendiente', 'vencida', 'pagada']).optional(),
});
