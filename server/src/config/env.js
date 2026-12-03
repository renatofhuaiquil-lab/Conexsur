// Carga y valida las variables de entorno una sola vez al iniciar.
// Si falta algo crítico, el servidor no arranca (falla rápido y de forma explícita).
import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PUERTO: z.coerce.number().int().min(0).default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_SECRETO: z.string().min(32, 'JWT_SECRETO debe tener al menos 32 caracteres'),
  JWT_EXPIRA_HORAS: z.coerce.number().positive().default(8),
  ORIGEN_CLIENTE: z.string().url().default('http://localhost:5173'),
  // Datos de la cuenta que recibe las transferencias (se muestran al cliente en el portal).
  TRANSFERENCIA_BANCO: z.string().default('Banco de ejemplo'),
  TRANSFERENCIA_TIPO_CUENTA: z.string().default('Cuenta corriente'),
  TRANSFERENCIA_NUMERO: z.string().default('00000000'),
  TRANSFERENCIA_TITULAR: z.string().default('CONEXSUR SpA'),
  TRANSFERENCIA_RUT: z.string().default('00.000.000-0'),
  TRANSFERENCIA_CORREO: z.string().default('pagos@conexsur.example'),
});

const resultado = esquema.safeParse(process.env);
if (!resultado.success) {
  console.error('Configuración inválida:', resultado.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = resultado.data;
export const esProduccion = env.NODE_ENV === 'production';
