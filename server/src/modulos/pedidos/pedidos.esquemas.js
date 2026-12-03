import { z } from 'zod';
import { camposPagina } from '../../utilidades/paginacion.js';

const uuid = z.string().uuid('Identificador inválido.');
export const ESTADOS_PEDIDO = ['solicitado', 'confirmado', 'despachado', 'entregado', 'cancelado'];

export const esquemaIdParam = z.object({ id: uuid });

export const esquemaCrearPedido = z.object({
  items: z
    .array(
      z.object({
        productoId: uuid,
        cantidad: z
          .number('Indica la cantidad.')
          .int('La cantidad debe ser un número entero.')
          .min(1)
          .max(5, 'Máximo 5 unidades por producto.'),
      }),
    )
    .min(1, 'Elige al menos un producto.')
    .max(10, 'Máximo 10 productos por pedido.')
    .refine((items) => new Set(items.map((i) => i.productoId)).size === items.length, 'Hay productos repetidos.'),
  comentario: z
    .string()
    .trim()
    .max(300, 'Máximo 300 caracteres.')
    .optional()
    .transform((c) => c || undefined),
});

export const esquemaCambiarEstado = z.object({
  estado: z.enum(['confirmado', 'despachado', 'entregado', 'cancelado']),
  nota: z.string().trim().min(3, 'Mínimo 3 caracteres.').max(300).optional(),
});

export const esquemaFiltroPedidos = z.object({ ...camposPagina, estado: z.enum(ESTADOS_PEDIDO).optional() });
