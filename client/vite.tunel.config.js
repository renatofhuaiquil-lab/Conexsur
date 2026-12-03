import { mergeConfig } from 'vite';
import base from './vite.config.js';

// Solo para la demostración con túnel de Cloudflare: permite abrir el servidor de desarrollo
// desde los dominios *.trycloudflare.com. No se usa en producción (ver docs/verificacion/demo_https_tunel.md).
export default mergeConfig(base, { server: { allowedHosts: ['.trycloudflare.com'] } });
