// Textos y colores de los estados. Siempre se muestra texto junto al color (accesibilidad).
export const TIPOS_VISITA = {
  instalacion: { texto: 'Instalación', barra: 'bg-lago-600', suave: 'bg-lago-50 text-lago-700' },
  soporte: { texto: 'Soporte', barra: 'bg-lluvia-600', suave: 'bg-lluvia-50 text-lluvia-600' },
  mantencion: { texto: 'Mantención', barra: 'bg-ambar-600', suave: 'bg-ambar-50 text-ambar-600' },
};
export const ESTADOS_VISITA = {
  solicitada: { texto: 'Pendiente', tono: 'ambar' },
  confirmada: { texto: 'Confirmada', tono: 'lago' },
  realizada: { texto: 'Realizada', tono: 'gris' },
  cancelada: { texto: 'Cancelada', tono: 'rojo' },
};
export const ESTADOS_SERVICIO = {
  activo: { texto: 'Activo', tono: 'verde' },
  cortado: { texto: 'Cortado', tono: 'rojo' },
};
export const ESTADOS_BOLETA = {
  pendiente: { texto: 'Pendiente', tono: 'ambar' },
  vencida: { texto: 'Vencida', tono: 'rojo' },
  pagada: { texto: 'Pagada', tono: 'verde' },
};
export const ESTADOS_PAGO = {
  en_revision: { texto: 'En revisión', tono: 'ambar' },
  por_rendir: { texto: 'Por rendir', tono: 'lago' },
  aprobado: { texto: 'Aprobado', tono: 'verde' },
  rechazado: { texto: 'Rechazado', tono: 'rojo' },
  anulado: { texto: 'Anulado', tono: 'gris' },
  fraude: { texto: 'Fraude', tono: 'rojo' },
};
export const METODOS_PAGO = { transferencia: 'Transferencia', efectivo: 'Efectivo' };
export const ESTADOS_PEDIDO = {
  solicitado: { texto: 'Solicitado', tono: 'ambar' },
  confirmado: { texto: 'Confirmado', tono: 'lago' },
  despachado: { texto: 'En camino', tono: 'lago' },
  entregado: { texto: 'Entregado', tono: 'verde' },
  cancelado: { texto: 'Cancelado', tono: 'gris' },
};
export const TIPOS_PRODUCTO = { equipo: 'Equipo', servicio: 'Servicio' };
