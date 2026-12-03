// Paginación de listados (RNF-11): parámetros validados y metadatos de respuesta.
import { z } from 'zod';

export const POR_PAGINA_PREDETERMINADO = 20;
export const POR_PAGINA_MAXIMO = 100;

/** Campos de consulta ?pagina=1&porPagina=20, para mezclar en el esquema de cada listado. */
export const camposPagina = {
  pagina: z.coerce.number().int('La página debe ser un número entero.').min(1).max(100_000).default(1),
  porPagina: z.coerce
    .number()
    .int('El tamaño de página debe ser un número entero.')
    .min(1)
    .max(POR_PAGINA_MAXIMO)
    .default(POR_PAGINA_PREDETERMINADO),
};

export const desplazamiento = ({ pagina, porPagina }) => (pagina - 1) * porPagina;

export const metadatos = (total, { pagina, porPagina }) => ({
  pagina,
  porPagina,
  total,
  paginas: Math.max(1, Math.ceil(total / porPagina)),
});
