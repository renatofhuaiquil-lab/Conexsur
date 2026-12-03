# Despliegue con HTTPS

Esta guía deja la plataforma funcionando en un servidor propio con HTTPS. Los archivos de configuración ya están en el repositorio
(`docker-compose.yml`, `docker-compose.https.yml`, `client/nginx.https.conf` y la carpeta `ops/`).

**Estado:** la configuración se probó en un entorno de desarrollo con Nginx 1.24 y un certificado autofirmado: redirección de HTTP a HTTPS, TLS 1.2 y 1.3 (TLS 1.1 se rechaza),
cabecera HSTS, cookie de sesión por HTTPS y subida de comprobantes de hasta 5 MB. **No se ha desplegado en un servidor real ni con un certificado emitido por una autoridad.** Ese paso es el que sigue pendiente.

El 2 de diciembre de 2026 se hizo además una demostración distinta: la aplicación, en modo desarrollo y desde un computador local, se abrió por HTTPS con un certificado válido mediante un túnel de Cloudflare. No usa esta guía (ni Nginx ni Docker), y la cookie de sesión no llevaba `Secure` por correr en desarrollo. Detalle y límites en [verificacion/demo_https_tunel.md](verificacion/demo_https_tunel.md).

## Por qué el sistema necesita HTTPS en producción

La API que levanta `docker-compose.yml` se ejecuta con `NODE_ENV=production`. En ese modo la cookie de sesión (`sesion`) lleva los atributos `httpOnly`, `SameSite=Strict` y `Secure`. Con `Secure`, el navegador solo guarda y envía la cookie por HTTPS, de modo que sin HTTPS el inicio de sesión no es confiable: algunos navegadores descartan la cookie, y algunos hacen una excepción con `localhost` (esa excepción no se verificó en este proyecto).

En el modo de desarrollo (`npm run dev`, con `NODE_ENV=development`) la cookie no lleva `Secure` y el sistema funciona por HTTP en `localhost`. Por eso la demostración local se hace en modo de desarrollo ([GUIA_INICIO.md](GUIA_INICIO.md), sección 5), y la publicación en un servidor requiere esta guía. Ese paso no se ha hecho: el sistema no está desplegado.

## Requisitos

- Un servidor Linux con Docker y Docker Compose, con los puertos 80 y 443 abiertos.
- Un dominio que apunte a la IP del servidor.
- Los datos bancarios reales de CONEXSUR para las transferencias.

## Pasos

1. Clonar el repositorio en el servidor y crear el archivo de variables: `cp .env.example .env`.
2. Completar `.env`:
   - `DB_CLAVE` y `JWT_SECRETO` con valores largos y aleatorios (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
   - `ORIGEN_CLIENTE=https://tu-dominio.cl` (sin barra final).
   - Las seis variables `TRANSFERENCIA_*` con los datos reales. Si falta alguna, Docker Compose no inicia. El valor `COMPLETAR` del archivo de ejemplo debe reemplazarse: Compose no lo detecta y los clientes verían ese texto como dato bancario.
3. Obtener el certificado con Let's Encrypt. Con el dominio apuntando al servidor y el puerto 80 libre:
   ```sh
   sudo certbot certonly --standalone -d tu-dominio.cl
   mkdir -p certs
   sudo cp /etc/letsencrypt/live/tu-dominio.cl/fullchain.pem /etc/letsencrypt/live/tu-dominio.cl/privkey.pem certs/
   ```
   Para probar sin dominio se puede usar un certificado autofirmado (el navegador muestra una advertencia): `sh ops/certificado-autofirmado.sh localhost`.
4. Levantar todo:
   ```sh
   docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
   ```
5. Verificar:
   - `http://tu-dominio.cl` redirige a `https://tu-dominio.cl`.
   - `https://tu-dominio.cl/api/salud` responde `{"estado":"ok"}`.
   - Se puede iniciar sesión (la cookie de sesión solo viaja por HTTPS en producción).
   - Cargar la semilla de demostración **no** corresponde en producción: crear el usuario administrador real directamente.

## Renovación del certificado

Let's Encrypt emite certificados de 90 días. Renovar con `sudo certbot renew` y copiar de nuevo los dos archivos a `certs/`, luego `docker compose -f docker-compose.yml -f docker-compose.https.yml restart web`.

## Respaldos

El servicio `respaldo` guarda cada día una copia comprimida de la base y conserva las 7 más recientes en el volumen `respaldos`.
La hora se define con `HORA_RESPALDO` (hora del contenedor, UTC; por defecto 06).

- Ver los respaldos: `docker compose run --rm --entrypoint ls respaldo /respaldos`.
- Probar la restauración completa (respalda, restaura en una base nueva y compara las filas de cada tabla): `ops/probar-restauracion.sh`.
- Restaurar un respaldo en una base vacía: `ops/restaurar.sh <archivo.sql.gz> <url_de_la_base>`.

La prueba de restauración se ejecutó con éxito en desarrollo (resultado en `docs/evidencias/respaldo_prueba_restauracion.txt`). Falta repetirla en el servidor de producción.
