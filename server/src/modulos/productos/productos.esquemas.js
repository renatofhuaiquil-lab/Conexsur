import { z } from 'zod';

const uuid = z.string().uuid('Identificador inválido.');
const precio = z
  .number('Indica un precio.')
  .int('El precio debe ser un número entero.')
  .positive('El precio debe ser mayor que cero.')
  .max(10_000_000);

const campos = {
  nombre: z.string().trim().min(3, 'Mínimo 3 caracteres.').max(80),
  descripcion: z.string().trim().min(5, 'Describe el producto en al menos 5 caracteres.').max(300),
  tipo: z.enum(['equipo', 'servicio']),
  precioClp: precio,
  precioPromocionClp: precio.nullable().optional(),
  promocionTexto: z.string().trim().min(3, 'Mínimo 3 caracteres.').max(60).nullable().optional(),
  activo: z.boolean().optional(),
};

/** La promoción exige precio y texto juntos, y el precio de promoción debe ser menor que el normal. */
export const promocionCoherente = ({ precioClp, precioPromocionClp, promocionTexto }) => {
  const conPrecio = precioPromocionClp != null;
  const conTexto = promocionTexto != null;
  return conPrecio === conTexto && (!conPrecio || precioPromocionClp < precioClp);
};
export const MENSAJE_PROMOCION = 'La promoción necesita un precio menor que el normal y un texto que la describa.';

export const esquemaIdParam = z.object({ id: uuid });
export const esquemaCrearProducto = z
  .object(campos)
  .refine(promocionCoherente, { message: MENSAJE_PROMOCION, path: ['precioPromocionClp'] });
export const esquemaEditarProducto = z
  .object(campos)
  .partial()
  .refine((d) => Object.keys(d).length > 0, 'Indica al menos un campo para cambiar.');
