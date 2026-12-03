# Guía de inicio

Sirve para instalar lo necesario, ejecutar CONEXSUR en el computador, correr las pruebas y recorrer el código para entenderlo o explicarlo. La arquitectura y las decisiones de diseño están en [ARQUITECTURA.md](ARQUITECTURA.md).

## Índice

1. [Requisitos](#1-requisitos)
2. [Instalar en macOS](#2-instalar-en-macos)
3. [Ejecutar en modo desarrollo](#3-ejecutar-en-modo-desarrollo)
4. [Ejecutar las pruebas](#4-ejecutar-las-pruebas)
5. [Preparar una demostración](#5-preparar-una-demostración)
6. [Ejecutar con Docker](#6-ejecutar-con-docker)
7. [Recorrido del código](#7-recorrido-del-código)
8. [Problemas frecuentes](#8-problemas-frecuentes)

## 1. Requisitos

| Programa | Versión | Para qué |
| --- | --- | --- |
| Node.js (incluye npm) | 22 o superior | API y cliente web |
| PostgreSQL | 16 | Base de datos |
| Git | cualquiera reciente | Control de versiones |
| Navegador | Chrome o similar | Probar el cliente web (la revisión cruzada se hizo con Chrome) |
| Visual Studio Code | opcional | Editar y recorrer el código |
| Docker y Docker Compose | opcional | Solo para el despliegue con contenedores (sección 6) |

No hace falta instalar Express, React, Vite ni Tailwind por separado: las dependencias del proyecto se instalan con `npm install`.

## 2. Instalar en macOS

Abre la Terminal (`Cmd + Espacio`, escribe «Terminal») e instala en este orden:

1. **Git.** Ejecuta `xcode-select --install` y acepta. Comprueba con `git --version`.
2. **Node.js 22 LTS.** En nodejs.org, descarga el instalador `.pkg` de la versión 22. Comprueba con `node -v` (debe decir `v22.x`) y `npm -v`.
3. **PostgreSQL 16 con Postgres.app.** En postgresapp.com descarga la aplicación, arrástrala a *Aplicaciones*, ábrela y pulsa *Initialize*. Debe aparecer un elefante en la barra de menú con el servidor en estado *Running*.
4. **`psql` y `createdb` en la Terminal.** Copia y pega (pide la clave del Mac):

   ```bash
   sudo mkdir -p /etc/paths.d && echo /Applications/Postgres.app/Contents/Versions/16/bin | sudo tee /etc/paths.d/postgresapp
   ```

   Cierra y vuelve a abrir la Terminal, y comprueba con `psql --version`.
5. **Visual Studio Code** (opcional), desde code.visualstudio.com.

En Windows o Linux se instalan Node.js 22 y PostgreSQL 16 con sus instaladores oficiales; el resto de los pasos es igual.

## 3. Ejecutar en modo desarrollo

1. Clona o descarga el repositorio y ábrelo en la Terminal (o en VS Code con *File → Open Folder…*).
2. Crea las dos bases de datos (con PostgreSQL en ejecución) y anota tu usuario del sistema:

   ```bash
   createdb conexsur
   createdb conexsur_test
   whoami
   ```

3. Configura la API:

   ```bash
   cd server
   cp .env.example .env
   cp .env.test.example .env.test
   ```

   En `server/.env` cambia dos líneas:
   - `DATABASE_URL=postgresql://TU_USUARIO@localhost:5432/conexsur` (con Postgres.app no hace falta clave en conexiones locales; si tu instalación usa una, agrégala: `usuario:clave@`).
   - `JWT_SECRETO=` con el resultado de `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

   En `server/.env.test` cambia solo `DATABASE_URL=postgresql://TU_USUARIO@localhost:5432/conexsur_test`. Las variables `TRANSFERENCIA_*` de `.env` tienen valores de ejemplo para desarrollo.

4. Instala, crea las tablas, carga los datos de demostración y arranca la API:

   ```bash
   npm install
   npm run migrar          # aplica server/db/*.sql
   npm run semilla         # usuarios, clientes, visitas, boletas, productos y pedidos de demostración
   npm run dev             # API en http://localhost:3000
   ```

5. En una segunda terminal, arranca el cliente web:

   ```bash
   cd client
   npm install
   npm run dev             # aplicación en http://localhost:5173
   ```

6. Abre `http://localhost:5173` (con `localhost`, no con `127.0.0.1`). La clave de todos los usuarios de demostración es `Demo1234!`:

   | Correo | Rol | Qué ve |
   | --- | --- | --- |
   | `admin@conexsur.cl` | Administrador | Resumen, clientes, calendario técnico y pagos |
   | `tecnico@conexsur.cl`, `tecnico2@conexsur.cl` | Técnico | Su agenda |
   | `cliente@conexsur.cl` | Cliente | Portal: inicio, visitas y pagos |

   En el modo de desarrollo, la pantalla de inicio de sesión muestra botones que cargan el correo y la clave de estas cuentas (después se pulsa Ingresar); en la versión compilada no aparecen. La clave `Demo1234!` existe solo en los datos de demostración, y `npm run semilla` se bloquea en producción.

Para volver a los datos de demostración originales: `cd server && npm run semilla -- --limpiar` (borra los datos de la base de desarrollo). Para probar el cierre de una visita por el técnico hace falta una visita confirmada que ya haya comenzado: la semilla deja una el jueves a las 08:00, y desde esa hora el técnico puede registrarla como realizada.

## 4. Ejecutar las pruebas

Desde `server`, con `server/.env.test` apuntando a la base `conexsur_test`:

```bash
npm test                    # 93 pruebas sobre PostgreSQL real (unos 8 segundos)
npm run lint                # ESLint
npm run format:check        # Prettier
```

Las pruebas **borran** los datos de la base indicada en `.env.test`: nunca debe apuntar a la base de desarrollo. El cliente tiene `npm run lint`, `npm run format:check` y `npm run build`, pero no pruebas automáticas propias.

La estrategia completa, los comandos de las verificaciones de restricciones y de concurrencia, y los resultados están en [PRUEBAS.md](PRUEBAS.md).

## 5. Preparar una demostración

Para mostrar el sistema en un computador sin servidor ni HTTPS, usa el modo de desarrollo (sección 3):

1. Deja los datos en su estado inicial: `cd server && npm run semilla -- --limpiar`.
2. Arranca la API (`npm run dev` en `server`) y el cliente (`npm run dev` en `client`).
3. Abre `http://localhost:5173` y usa los botones de cuentas de demostración (administrador, técnico y cliente) y luego Ingresar. Para tener los tres roles abiertos a la vez, usa perfiles distintos del navegador o ventanas de incógnito: la sesión va en una cookie y un mismo navegador conserva una sola.
4. Para probar un pago completo: con el cliente, en Pagos, pagar la boleta por transferencia subiendo cualquier imagen JPG o PNG como comprobante; con el administrador, en Pagos, abrir el pago y aprobarlo.

En producción la cookie de sesión lleva el atributo `Secure` y exige HTTPS; por eso la demostración local se hace en modo de desarrollo. Ver [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md).

## 6. Ejecutar con Docker

```bash
cp .env.example .env        # completar claves y los datos de la cuenta que recibe las transferencias
docker compose up -d --build
```

Levanta cuatro servicios: `db` (PostgreSQL, sin puerto expuesto), `api`, `respaldo` (copia diaria de la base) y `web` (Nginx con el cliente). La API se ejecuta con `NODE_ENV=production`, por lo que necesita HTTPS: ver [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md). Si falta alguna variable `TRANSFERENCIA_*`, Docker Compose no inicia.

## 7. Recorrido del código

El código de la API sigue el patrón `rutas → controlador → servicio → repositorio` (más `esquemas` con zod). El SQL vive solo en los repositorios. Un orden de lectura que va de lo más estable a lo más visible:

1. `server/db/001_schema.sql` y `003_pagos_manuales.sql`: tablas, restricciones (en especial `visitas_sin_cruce`), índices únicos parciales y el disparador de transiciones de pago. Ver [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md).
2. `server/src/app.js` y `server/src/middlewares/`: por dónde pasa cada solicitud (sesión, rol, validación, `Origin`, errores).
3. `server/src/modulos/auth/`: inicio de sesión, hash con scrypt, bloqueo por intentos y cookie `httpOnly`.
4. `server/src/modulos/visitas/`: franjas libres y cómo se evita que dos solicitudes tomen la misma.
5. `server/src/modulos/boletas/` y `pagos/`: transferencia con comprobante, efectivo con recibo, revisión del administrador y control del fraude. Ver [PAGOS.md](PAGOS.md).
6. `client/src/App.jsx`, `contexto/AuthContexto.jsx` y `componentes/RutaProtegida.jsx`: rutas por rol.
7. `client/src/paginas/portal/NuevaVisita.jsx`, `componentes/CalendarioSemanal.jsx`, `componentes/PagoTransferencia.jsx` y `componentes/DetallePago.jsx`.
8. `server/tests/`: una prueba por criterio de aceptación; el nombre lleva el código de la historia.

El mapa completo del código está en [ARQUITECTURA.md](ARQUITECTURA.md) (sección 11) y la referencia de los 43 endpoints en [API.md](API.md).

Preguntas para ensayar con las propias palabras:

- ¿Por qué la sesión va en una cookie `httpOnly` y no en `localStorage`?
- ¿Qué pasa si dos clientes piden el último horario al mismo tiempo?
- ¿Cómo se evita que un técnico tenga dos visitas a la misma hora?
- ¿Por qué el monto de un pago lo define la boleta y no el navegador?
- ¿Qué impide pagar dos veces la misma boleta, o reutilizar el mismo comprobante?
- ¿Qué ocurre cuando el administrador marca un comprobante como falso?
- ¿Por qué hay capas (ruta, controlador, servicio, repositorio) y qué hace cada una?
- ¿Qué verifica cada nivel de prueba y qué no se verificó?

El uso de asistentes de IA en el proyecto está declarado en el Anexo A del informe final.

## 8. Problemas frecuentes

- *`command not found: node`, `psql` o `createdb`*: cierra y abre de nuevo la Terminal y VS Code.
- *`role "..." does not exist`*: el usuario de `DATABASE_URL` no es el de `whoami`.
- *`connection refused` a PostgreSQL*: abre Postgres.app y pulsa *Start*.
- *«Origen no permitido» al iniciar sesión*: abriste el sitio con `127.0.0.1`; usa `localhost`.
- *`Configuración inválida` al arrancar la API*: falta una variable de `.env` o `JWT_SECRETO` tiene menos de 32 caracteres.
- *Las pruebas fallan con errores de conexión*: revisa `server/.env.test` y que exista la base `conexsur_test`.
- *Volver a los datos de demostración*: en `server`, `npm run semilla -- --limpiar`.
