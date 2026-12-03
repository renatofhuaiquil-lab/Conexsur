# Arquitectura de CONEXSUR

Documento de arquitectura de la Plataforma CONEXSUR: sistema web de gestión, agendamiento de visitas técnicas y pagos de un proveedor de internet. Describe cómo está construido el sistema que está en este repositorio, no cómo se planificó: cada afirmación se contrastó con el código.

**Versión:** 1 de diciembre de 2026. Reemplaza al documento de arquitectura de octubre y noviembre (en [`historico/`](historico/)), que todavía describe un modelo de pagos con Mercado Pago que se descartó el 5 de noviembre.

## Índice

1. [Alcance y contexto](#1-alcance-y-contexto)
2. [Vista general](#2-vista-general)
3. [Capas del servidor y recorrido de una solicitud](#3-capas-del-servidor-y-recorrido-de-una-solicitud)
4. [Tecnologías](#4-tecnologías)
5. [Módulos del servidor](#5-módulos-del-servidor)
6. [Cliente web](#6-cliente-web)
7. [Datos](#7-datos)
8. [Seguridad](#8-seguridad)
9. [Despliegue y operación](#9-despliegue-y-operación)
10. [Decisiones de arquitectura](#10-decisiones-de-arquitectura)
11. [Mapa del código](#11-mapa-del-código)
12. [Limitaciones conocidas](#12-limitaciones-conocidas)
13. [Diagramas](#13-diagramas)

## 1. Alcance y contexto

CONEXSUR atiende a tres tipos de usuario, cada uno con su propia vista:

| Rol | Qué hace en el sistema |
|---|---|
| Cliente | Consulta su plan, el estado del servicio y sus boletas; solicita visitas técnicas; informa el pago de una boleta por transferencia con comprobante. |
| Técnico | Ve solo las visitas que tiene asignadas y registra el cobro en efectivo en el domicilio. |
| Administrador | Registra clientes, corta o reactiva el servicio, confirma visitas y asigna técnico, genera las boletas del mes y revisa los pagos. |

El producto mínimo cubre 10 de las 11 historias de usuario comprometidas (HU-01, 03, 04, 07, 08, 09, 12, 13, 14 y 15). Falta HU-21, el despliegue y la validación con CONEXSUR: el sistema no está publicado. Las demás historias del backlog (HU-02, 05, 06, 10, 11, 16 a 20) están diferidas.

**Requisitos que condicionan la arquitectura:**

- Dos desarrolladores y unas seis semanas de trabajo: la arquitectura tiene que ser simple de operar y de explicar.
- Datos personales de clientes y comprobantes de pago: la seguridad y la trazabilidad pesan más que la velocidad de desarrollo.
- Las reglas críticas (no cruzar visitas, no pagar dos veces una boleta) no pueden depender de que cada pantalla o cada ruta las recuerde.
- El pago con pasarela requiere un comercio habilitado y HTTPS; como no estaban disponibles, el pago es manual con revisión de un administrador.

## 2. Vista general

El sistema es una aplicación cliente-servidor en tres capas: una aplicación web de una sola página (React), una API REST (Express) y una base de datos relacional (PostgreSQL).

![Diagrama de componentes: cliente web, Nginx, API con sus middlewares y once módulos, y PostgreSQL](diagramas/02_componentes.png)

- El **cliente web** es una SPA en React 19 con Tailwind CSS 4, compilada con Vite. Habla con la API solo con `fetch` a `/api`, con la cookie de sesión.
- **Nginx** entrega el cliente compilado y reenvía `/api` a la API. En producción termina el HTTPS.
- La **API** es un monolito modular en Node.js 22 y Express 5: un proceso con once módulos por dominio. No guarda estado en memoria: la sesión viaja en una cookie firmada.
- **PostgreSQL 16** guarda los datos, los comprobantes y la auditoría, y hace cumplir las reglas de integridad.

## 3. Capas del servidor y recorrido de una solicitud

Cada módulo del servidor sigue el patrón **rutas → controlador → servicio → repositorio**, con un archivo de **esquemas** (zod) que valida la entrada.

| Capa | Responsabilidad | No debe hacer |
|---|---|---|
| Middlewares | Autenticación (cookie con JWT), autorización por rol, validación con zod, verificación de `Origin`, límite de solicitudes y manejo central de errores. | Reglas de negocio. |
| Rutas | Asocian cada URL con sus middlewares y su controlador. | Lógica de cualquier tipo. |
| Controlador | Traduce la solicitud HTTP en una llamada al servicio y la respuesta en JSON con su código de estado. | Consultas SQL o reglas de negocio. |
| Servicio | Reglas de negocio, transacciones y auditoría. Ejemplo: aprobar un pago, marcar sus boletas como pagadas y registrar quién lo hizo, en una sola transacción. | Conocer HTTP (`req` y `res`). |
| Repositorio | Todo el SQL, siempre parametrizado, con bloqueo de filas (`FOR UPDATE`) donde hay decisiones concurrentes. | Reglas de negocio. |

El módulo de **pagos** es la excepción: sus rutas llaman al servicio directamente, sin archivo de controlador. Los demás módulos siguen el patrón completo; los de solo lectura (planes, técnicos, resumen, portal) no tienen esquemas porque no reciben datos.

**Recorrido de `POST /api/pagos/transferencia`**, como ejemplo:

1. `app.js` aplica `helmet`, CORS, el lector de JSON (100 kB) y el lector de cookies, y monta el router de `/api`.
2. `verificarOrigen` rechaza la solicitud si trae un `Origin` distinto del cliente permitido.
3. `autenticar` verifica el JWT de la cookie `sesion` (algoritmo fijado en HS256) y deja `req.usuario`; `autorizar('cliente')` comprueba el rol.
4. `validar(esquemaTransferencia)` valida y normaliza el cuerpo: boletas sin repetir, monto entero, número de operación en mayúsculas, fecha válida.
5. `pagos.servicio.reportarTransferencia` abre una transacción y comprueba que las boletas son del cliente, que no están pagadas, que la suma coincide con el monto, que no se superó el máximo de rechazos y que el comprobante es de quien lo subió y no se usó antes.
6. `pagos.repositorio` inserta el pago `en_revision` y sus boletas. Si un índice único se viola (por ejemplo, dos solicitudes simultáneas por la misma boleta), PostgreSQL rechaza la segunda y el servicio la traduce en un `409` con un mensaje claro.
7. El servicio registra la auditoría dentro de la misma transacción y devuelve el pago.
8. Si algo falla, `manejarErrores` responde con el formato `{ error: { codigo, mensaje } }` sin detalles internos.

## 4. Tecnologías

Versiones declaradas en `package.json`.

| Capa | Tecnología | Función |
|---|---|---|
| Cliente | React 19.3, React Router 7.18, Tailwind CSS 4.3, Vite 8.3, lucide-react 1.56 | Interfaz responsiva con tres vistas según el rol. |
| API | Node.js 22 o superior, Express 5.3, zod 4.6 | Rutas y validación de toda entrada. |
| Seguridad | helmet 8.3, cors 2.8, express-rate-limit 8.7, jsonwebtoken 9.0, cookie-parser 1.4 y scrypt (módulo `crypto` de Node) | Cabeceras seguras, origen restringido, límite de solicitudes, sesión firmada y hash de claves. |
| Datos | PostgreSQL 16 con `pgcrypto`, `citext` y `btree_gist`; controlador `pg` 8.23 | Restricciones declarativas y transacciones. |
| Calidad | ESLint 9.39, Prettier 3.10 y `node:test` (incluido en Node.js) | Análisis estático, formato y pruebas contra una base real. |
| Despliegue | Docker Compose (db, api, respaldo, web), Nginx 1.27 con TLS 1.2 y 1.3 | Cuatro contenedores; HTTPS como complemento. |

## 5. Módulos del servidor

Los once módulos están en `server/src/modulos`. Cada uno es dueño de sus rutas y de su SQL.

| Módulo | Prefijo | Responsabilidad | Historias |
|---|---|---|---|
| `auth` | `/api/auth` | Inicio y cierre de sesión, usuario actual, bloqueo por intentos fallidos. | HU-01 |
| `clientes` | `/api/clientes` | Alta, listado paginado, ficha y corte o reactivación del servicio. | HU-03, HU-04 |
| `planes` | `/api/planes` | Catálogo de planes activos. | HU-03 |
| `visitas` | `/api/visitas` | Disponibilidad por franja, solicitud, calendario, confirmación con técnico y control de cruces. | HU-07, HU-08, HU-09 |
| `tecnicos` | `/api/tecnicos` | Lista de técnicos activos para asignar visitas. | HU-09 |
| `portal` | `/api/portal` | Vista del cliente: plan, estado, boleta pendiente con alerta, próxima visita y boletas. | HU-12, HU-13 |
| `resumen` | `/api/resumen` | Indicadores del panel del administrador. | HU-20 (parcial) |
| `boletas` | `/api/boletas` | Generación mensual (una por cliente activo con plan, vence el día 10, sin duplicados) y consulta por cliente. | H2, HU-15 |
| `pagos` | `/api/pagos` | Instrucciones, comprobantes, transferencia, efectivo y revisión del administrador. Ver [PAGOS.md](PAGOS.md). | HU-14, HU-15 |
| `productos` | `/api/productos` | Catálogo de planes, servicios y equipos con promociones; lo mantiene el administrador. | M-03 |
| `pedidos` | `/api/pedidos` | Pedidos del cliente y su gestión por el administrador (confirmar, despachar, entregar, cancelar). Sin pago en línea. | M-04 |

Código compartido en `server/src`: `config/` (variables de entorno validadas al iniciar y parámetros de agenda y de pagos), `db/` (conexión, transacciones, migraciones y semilla), `middlewares/` y `utilidades/` (claves, RUT, auditoría, errores y paginación). La referencia de cada endpoint está en [API.md](API.md).

## 6. Cliente web

La aplicación tiene 15 pantallas repartidas en tres vistas según el rol. Las rutas están protegidas con `RutaProtegida`, que redirige a quien no tiene el rol; esto mejora la experiencia, pero la seguridad la impone el servidor en cada endpoint.

| Vista | Pantallas | Rutas |
|---|---|---|
| Sin sesión | Inicio de sesión | `/login` |
| Administrador | Resumen, Clientes, Ficha del cliente, Calendario, Pagos, Pedidos, Catálogo | `/admin`, `/admin/clientes`, `/admin/clientes/:id`, `/admin/calendario`, `/admin/pagos`, `/admin/pedidos`, `/admin/catalogo` |
| Técnico | Mi agenda (con cobro en efectivo y cierre de la visita con nota) | `/tecnico` |
| Cliente | Inicio, Mis visitas (con cancelación), Agendar visita (3 pasos), Pagos, Tienda, Mis pedidos | `/portal`, `/portal/visitas`, `/portal/visitas/nueva`, `/portal/pagos`, `/portal/tienda`, `/portal/pedidos` |

Estructura de `client/src`: `api/` (acceso único a la API: cookies, formato de errores y subida de comprobantes), `componentes/` (layouts por rol, calendario semanal, detalle de visita y de pago, formularios), `contexto/` (sesión), `hooks/`, `lib/` (fechas, etiquetas y errores) y `paginas/`. En desarrollo, Vite redirige `/api` al servidor Express para evitar problemas de CORS y de cookies.

Decisiones de diseño de la interfaz: formularios de tres pasos o menos, diseño desde 360 px, calendario como grilla en escritorio y como agenda por día en el teléfono, y estados del servicio y de los pagos comunicados con texto y color, no solo con color.

## 7. Datos

Doce tablas de negocio con tipos enumerados, restricciones, índices y disparadores en PostgreSQL. El diccionario completo está en [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md).

![Diagrama entidad-relación](diagramas/05_er.png)

Principios:

- **Las reglas críticas viven en la base**, además de en el servicio: exclusión de cruces de visitas, un solo pago vigente por boleta, número de operación y comprobante no reutilizables, folio de recibo único, y transiciones de estado del pago válidas.
- **Los montos son enteros** en pesos chilenos y los identificadores, UUID.
- **Nada se borra**: los pagos se anulan o se marcan como fraude y toda acción relevante queda en `auditoria`.
- **Los comprobantes se guardan dentro de la base** y solo los entrega la API a quien tiene permiso.

## 8. Seguridad

| Control | Cómo está implementado | Dónde |
|---|---|---|
| Autenticación | Sesión en un JWT firmado con HS256 dentro de la cookie `sesion` (`HttpOnly`, `SameSite=Strict` y `Secure` en producción), con duración de 8 horas. | `auth/`, `middlewares/autenticar.js` |
| Contraseñas | scrypt con sal única de 16 bytes y comparación en tiempo constante. Los parámetros de costo son los predeterminados de Node.js y no se ajustaron. | `utilidades/claves.js` |
| Fuerza bruta | Bloqueo de la cuenta por 15 minutos tras 5 fallos, 30 intentos por IP cada 15 minutos, mensaje genérico y hash falso para igualar el tiempo de respuesta si el correo no existe. | `auth.servicio.js`, `auth.rutas.js` |
| Autorización | `autorizar(...roles)` en cada ruta; datos del cliente filtrados por la sesión (un cliente solo ve lo suyo, un técnico solo sus visitas). | `middlewares/autorizar.js` |
| CSRF | `SameSite=Strict`, verificación de `Origin` en `POST` y `PATCH`, y API que solo acepta JSON o los tres tipos de archivo del comprobante. | `middlewares/origen.js` |
| Validación | zod en toda entrada, con consultas SQL parametrizadas; ningún dato se concatena en el SQL. | `*.esquemas.js`, `*.repositorio.js` |
| Archivos | Solo JPG, PNG o PDF de hasta 5 MB, con comprobación de la firma real del archivo y hash SHA-256; se entregan sin caché. | `pagos.servicio.js` |
| Errores | Manejo central sin detalles internos; conversión de errores de la base en `409`. | `middlewares/errores.js` |
| Auditoría | 15 tipos de acción con usuario, entidad, detalle e IP. | `utilidades/auditoria.js` |
| Cabeceras | `helmet`, `x-powered-by` desactivado, CORS restringido, y en Nginx `nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy`; con HTTPS, también HSTS. | `app.js`, `client/nginx*.conf` |
| Dependencias | `npm audit` sin vulnerabilidades conocidas el 2 de diciembre de 2026 en servidor y cliente, después de actualizar `cross-spawn` y `react-router`. | [`evidencias/calidad_salida.txt`](evidencias/calidad_salida.txt) |
| Análisis estático | `eslint-plugin-security`: 0 errores y 24 advertencias, todas revisadas y descartadas (2 de diciembre de 2026). | [`verificacion/seguridad_estatica.md`](verificacion/seguridad_estatica.md) |

**Lo que no se hizo:** no hay pruebas de penetración ni de seguridad dinámica (el análisis estático es solo de código y basado en reglas), no hay alertas sobre la auditoría, y el sistema no está publicado con HTTPS. La correspondencia con las diez categorías de OWASP Top 10:2025 está en el informe final, sección 5.4.

**Producción exige HTTPS.** En producción la cookie de sesión lleva `Secure`: el navegador no la guarda si el sitio se abre por HTTP, y el inicio de sesión no funciona (algunos navegadores hacen una excepción con `localhost`, que no se verificó en este proyecto). Para demostrar el sistema sin HTTPS se ejecuta en desarrollo (`npm run dev`), donde la cookie no lleva `Secure`. Ver [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md).

## 9. Despliegue y operación

![Diagrama de despliegue](diagramas/04_despliegue.png)

`docker-compose.yml` define cuatro servicios:

| Servicio | Imagen | Función |
|---|---|---|
| `db` | `postgres:16-alpine` | Base de datos. No publica ningún puerto: solo la alcanza la red interna. |
| `api` | `node:22-alpine`, usuario sin privilegios | Aplica las migraciones y luego inicia la API. Exige las variables `TRANSFERENCIA_*`. |
| `respaldo` | `postgres:16-alpine` | Copia comprimida diaria de la base (`pg_dump`), con retención de las 7 más recientes. |
| `web` | `nginx:1.27-alpine` | Entrega el cliente compilado, reenvía `/api` a la API y permite subidas de hasta 6 MB. |

`docker-compose.https.yml` agrega el puerto 443, el certificado y la configuración `client/nginx.https.conf`: redirección de HTTP a HTTPS, TLS 1.2 y 1.3, HSTS y desafío de Let's Encrypt. Se probó en desarrollo con un certificado autofirmado; **no se desplegó en un servidor real**. La carpeta `ops/` contiene el respaldo, la restauración, la prueba de restauración y el generador del certificado autofirmado. Los pasos están en [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md).

## 10. Decisiones de arquitectura

Cada decisión indica el motivo, la alternativa que se descartó y dónde se puede comprobar en el código.

| N.º | Decisión | Motivo | Alternativa descartada | Dónde se ve |
|---|---|---|---|---|
| AD-1 | Monolito modular: un proceso con once módulos por dominio. | Equipo de dos personas y plazo corto; menor costo de operación y de despliegue. | Microservicios: el costo de operar varios servicios no se compensa con ningún beneficio en este alcance. | `server/src/app.js`, `server/src/modulos/` |
| AD-2 | Sesión en cookie `httpOnly` con `SameSite=Strict`, más verificación de `Origin`. | El JavaScript de la página no puede leer la sesión, lo que limita el robo por XSS. `Strict` y `Origin` mitigan CSRF. | Token en `localStorage`: lo puede leer cualquier script inyectado. | `auth.controlador.js`, `middlewares/origen.js` |
| AD-3 | Contraseñas con scrypt y sal única por usuario. | Función de derivación con costo de memoria, incluida en Node.js: no exige compilar módulos nativos en el despliegue. El requisito RNF-01 nombra bcrypt o argon2; la desviación está declarada. | bcrypt o argon2: requieren dependencias nativas. | `utilidades/claves.js` |
| AD-4 | El monto de un pago lo define la boleta: el servidor calcula el total de las boletas y rechaza cualquier otro valor. | El navegador no puede alterar el valor a pagar ni pagar de menos. | Aceptar el monto que informa el cliente. | `pagos.servicio.js` (`cargarBoletas`) |
| AD-5 | Pagos manuales: transferencia con comprobante o efectivo con recibo, y ningún pago se aprueba sin un administrador. | Mercado Pago y Webpay exigen un comercio habilitado y HTTPS para cobrar a clientes reales, y no estaban disponibles. La revisión humana compara el comprobante con la cartola del banco. Decidido el 5 de noviembre de 2026. | Pasarela de pago con confirmación automática (Webpay, luego Mercado Pago). | `pagos.servicio.js`, [PAGOS.md](PAGOS.md) |
| AD-6 | Las reglas contra duplicados y fraude viven en la base: índices únicos parciales y máximo de 3 rechazos por boleta. | Dos solicitudes simultáneas no pueden pasar una validación hecha solo en código; la base las serializa. | Controlar solo en el código de la aplicación: vulnerable a condiciones de carrera. | `server/db/003_pagos_manuales.sql` |
| AD-7 | El cruce de horarios de un técnico se impide con una restricción de exclusión en PostgreSQL. | La base garantiza la regla aunque dos administradores confirmen a la vez. | Validar solo en el servicio. | `visitas_sin_cruce` en `001_schema.sql`, `visitas.servicio.js` |
| AD-8 | Migraciones SQL versionadas, aplicadas por un script propio. | Esquema reproducible en desarrollo, pruebas y producción. | Crear las tablas a mano o sincronizar el esquema desde un ORM. | `server/db/`, `server/src/db/migrar.js` |
| AD-9 | Docker Compose con la base de datos sin puerto expuesto. | Reduce la superficie de ataque y hace el despliegue repetible. | Instalar y configurar cada servicio a mano. | `docker-compose.yml` |
| AD-10 | Los comprobantes se guardan en la base de datos (`BYTEA`) con su hash SHA-256. | No hay carpeta pública con archivos, el respaldo diario los incluye sin otro paso y un archivo no puede quedar huérfano de su pago. | Archivos en una carpeta del servidor o en un almacenamiento de objetos: otro componente que respaldar y proteger. Costo aceptado: la base crece con cada comprobante (máximo 5 MB). | `003_pagos_manuales.sql` (`comprobantes`), `pagos.servicio.js` |
| AD-11 | Un pago no se borra ni se edita libremente: cambia de estado por transiciones válidas que verifica un disparador, y todo queda en la auditoría. | Una anulación o un fraude debe dejar rastro; un registro borrado impediría explicar qué pasó con una boleta. | Permitir borrar o modificar pagos desde la aplicación. | `fn_validar_transicion_pago`, `pagos.servicio.js` (`resolverPago`) |

Las decisiones AD-4 a AD-6 de la versión anterior de este documento correspondían al diseño con Mercado Pago (monto y preferencia creados por el servidor, confirmación consultando la API de la pasarela e idempotencia por aviso); se reemplazaron por las actuales al cambiar el modelo de pagos.

## 11. Mapa del código

```text
Conexsur/
|-- server/
|   |-- db/                    001_schema.sql, 002_semilla.sql, 003_pagos_manuales.sql
|   |-- src/
|   |   |-- app.js             Construye la aplicación Express (sin abrir el puerto, para poder probarla)
|   |   |-- index.js           Arranque y cierre ordenado
|   |   |-- config/            env.js (variables validadas), agenda.js, pagos.js
|   |   |-- db/                pool.js (conexión y transacciones), migrar.js, semilla.js
|   |   |-- middlewares/       autenticar, autorizar, validar, origen, errores
|   |   |-- modulos/           auth, clientes, planes, visitas, tecnicos, portal, resumen, boletas, pagos
|   |   `-- utilidades/        claves (scrypt), rut, auditoría, errores, paginación
|   `-- tests/                 93 pruebas (node:test) y verificacion/concurrencia.js
|-- client/
|   |-- src/                   api, componentes, contexto, hooks, lib, paginas/{admin,tecnico,portal}
|   |-- nginx.conf             Nginx sin HTTPS
|   `-- nginx.https.conf       Nginx con HTTPS
|-- ops/                       respaldo, restauración y prueba de restauración
`-- docs/                      esta documentación
```

## 12. Limitaciones conocidas

Estas limitaciones están declaradas también en el informe final.

- **No está publicado.** Falta un servidor y un certificado real (HU-21). La configuración HTTPS se probó solo en desarrollo, con un certificado autofirmado; además, el 2 de diciembre se ejecutó la aplicación por HTTPS con un certificado válido mediante un túnel de Cloudflare desde un computador local, en modo desarrollo (ver [demo_https_tunel.md](verificacion/demo_https_tunel.md)).
- **Sin prueba de aceptación con CONEXSUR.** El comprobante de transferencia lo verifica una persona; no hay conciliación automática con el banco.
- **Pruebas manuales ejecutadas por la IA.** Los 22 casos de la revisión cruzada los ejecutó el asistente, no los integrantes; ver [REVISION_CRUZADA.md](REVISION_CRUZADA.md).
- **El cliente web no tiene pruebas unitarias ni de componentes**; se verificó con la compilación, ESLint, la revisión cruzada y una prueba de humo con navegador (22 comprobaciones, solo en Chrome).
- **Rendimiento medido solo en local; sin pruebas de penetración.** La prueba de carga (50 conexiones simultáneas, solo lecturas, datos de demostración, una sola máquina) dio un percentil 99 de hasta 83 ms; no se midió el servidor real ni con volumen de datos. RNF-12 no se verificó, y RNF-07, RNF-08 y RNF-16 se verificaron solo en parte.
- **Sin notificaciones** (correo o mensaje) ni alertas sobre la auditoría; no es una aplicación instalable (PWA) todavía.
- **Los comprobantes dentro de la base** hacen crecer el respaldo; con mucho volumen habría que revisar AD-10.

## 13. Diagramas

Los nueve diagramas están en [`diagramas/`](diagramas/), con sus fuentes editables en [`diagramas/fuentes/`](diagramas/fuentes/) (Graphviz `.dot` y Mermaid `.mmd`).

| Diagrama | Archivo |
|---|---|
| Casos de uso | [`01_casos_de_uso.png`](diagramas/01_casos_de_uso.png) |
| Componentes | [`02_componentes.png`](diagramas/02_componentes.png) |
| Clases | [`03_clases.png`](diagramas/03_clases.png) |
| Despliegue | [`04_despliegue.png`](diagramas/04_despliegue.png) |
| Entidad-relación | [`05_er.png`](diagramas/05_er.png) |
| Estados del pago | [`06_estados_pago.png`](diagramas/06_estados_pago.png) |
| Secuencia: solicitud y confirmación de una visita | [`07_secuencia_visita.png`](diagramas/07_secuencia_visita.png) |
| Secuencia: pago por transferencia | [`08_secuencia_pago.png`](diagramas/08_secuencia_pago.png) |
| Mapa de actores | [`09_mapa_de_actores.png`](diagramas/09_mapa_de_actores.png) |

## Documentos relacionados

[API.md](API.md) · [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) · [PAGOS.md](PAGOS.md) · [PRUEBAS.md](PRUEBAS.md) · [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md) · [GUIA_INICIO.md](GUIA_INICIO.md)
