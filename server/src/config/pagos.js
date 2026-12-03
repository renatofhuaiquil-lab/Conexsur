// Parámetros de boletas y pagos manuales (transferencia con comprobante y efectivo).
export const DIA_VENCIMIENTO = 10; // las boletas del mes vencen el día 10
export const MAX_RECHAZOS_POR_BOLETA = 3; // tras 3 rechazos el cliente debe contactar a CONEXSUR
export const TAMANO_MAX_COMPROBANTE = 5 * 1024 * 1024; // 5 MB
export const DIAS_MAX_ANTIGUEDAD_PAGO = 60; // no se acepta un pago con fecha de hace más de 60 días
export const TIPOS_COMPROBANTE = ['image/jpeg', 'image/png', 'application/pdf'];
