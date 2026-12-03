# Demostración con HTTPS mediante túnel (2 de diciembre de 2026)

## Qué se hizo

La plataforma se ejecutó en un MacBook Pro Intel (macOS) en modo desarrollo, con PostgreSQL 16 local, y se publicó por HTTPS con un túnel rápido de Cloudflare (`cloudflared` 2026.11.2, sin cuenta). El túnel entrega una dirección `https://….trycloudflare.com` con un certificado válido emitido por Cloudflare, y reenvía el tráfico al servidor de desarrollo del cliente (puerto 5173), que a su vez reenvía `/api` a la API (puerto 3000).

Para que funcione hay dos ajustes, ninguno en el código de la aplicación:

- `client/vite.tunel.config.js`: permite abrir Vite desde los dominios `*.trycloudflare.com`.
- `ORIGEN_CLIENTE` en `server/.env`: debe valer la dirección del túnel, porque la API rechaza en métodos que modifican datos un `Origin` distinto (defensa CSRF, `server/src/middlewares/origen.js`).

`docs/verificacion/demo_conexsur.sh` automatiza todo (levanta el cliente, abre el túnel, escribe la dirección en `ORIGEN_CLIENTE`, levanta la API y, al detenerse con Ctrl+C, restaura `ORIGEN_CLIENTE`). Variable `RAIZ`: carpeta del proyecto (por defecto `~/Downloads/Conexsur`); variable `CF`: ruta del binario `cloudflared`.

## Qué se verificó

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Pantalla de inicio de sesión por la dirección HTTPS | Carga correctamente | `docs/evidencias/demo_https/01_login_por_tunel.png` |
| Inicio de sesión como administrador y panel de resumen | Funciona | `docs/evidencias/demo_https/02_administrador_por_tunel.png` |
| Estado de la conexión en Chrome | "La conexión es segura" y "El certificado es válido" | `docs/evidencias/demo_https/03_conexion_segura.png` |
| Inicio de sesión como técnico y como cliente | Funciona (informado por Renato; sin captura) | — |
| Portal del cliente desde un teléfono | Funciona (informado por Renato; sin captura) | — |
| El script levanta todo con un comando y se detiene con Ctrl+C | Funciona (informado por Renato; sin captura) | — |
| `npm test` en el mismo equipo | 66 de 66 pruebas pasan | `docs/evidencias/npm_test_salida_mac.txt` |

## Qué no demuestra

- **No es un despliegue en producción.** La dirección cambia cada vez que se reinicia el túnel, funciona solo mientras el computador y los procesos estén encendidos, y el servicio gratuito sin cuenta no tiene garantía de disponibilidad ni condiciones de producción. La historia HU-21 y el requisito RNF-02 no cambian de estado.
- **La cookie de sesión no llevaba `Secure` en esta prueba**, porque la API corría con `NODE_ENV=development`; ese atributo solo se activa en producción. Por tanto, esta prueba no verifica el comportamiento de la cookie `Secure` por HTTPS. Esa parte sigue cubierta solo por la prueba con certificado autofirmado de [DESPLIEGUE_HTTPS.md](../DESPLIEGUE_HTTPS.md).
- No se probó Nginx, TLS 1.2/1.3 ni HSTS en esta demostración (el TLS lo termina Cloudflare, no el proyecto).
- No hubo prueba de aceptación con CONEXSUR, ni pruebas de penetración.
- Ocasionalmente el servicio devuelve `429` al crear el túnel; el script reintenta cada 30 segundos.
