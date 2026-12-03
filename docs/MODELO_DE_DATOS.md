# Modelo de datos

Diccionario de datos de la base de CONEXSUR, en **PostgreSQL 16.15**. Describe las tablas y sus columnas, los tipos enumerados, las restricciones, los índices, los disparadores y las reglas que la base hace cumplir por sí sola.

**Versión:** 2 de diciembre de 2026. **Estado:** generado desde el catálogo real de PostgreSQL (`information_schema` y `pg_catalog`) tras aplicar las cuatro migraciones en orden; las descripciones se revisaron contra los archivos de `server/db`.

| Elemento | Cantidad |
|---|---|
| Tablas | 13: las 12 del modelo y `migraciones` (control interno del script de migración) |
| Columnas | 122 en las 12 tablas del modelo (124 con `migraciones`) |
| Tipos enumerados | 9 |
| Restricciones | 73: 13 claves primarias, 19 foráneas, 10 únicas, 30 CHECK y 1 de exclusión |
| Índices | 40 (incluyen los de las claves primarias y de las restricciones únicas) |
| Disparadores | 11, con 5 funciones propias en PL/pgSQL |
| Extensiones | `pgcrypto`, `citext`, `btree_gist` (y `plpgsql`, incluida de fábrica) |

## Índice

1. [Convenciones](#1-convenciones)
2. [Diagrama entidad-relación](#2-diagrama-entidad-relación)
3. [Tablas y columnas](#3-tablas-y-columnas)
4. [Tipos enumerados](#4-tipos-enumerados)
5. [Restricciones](#5-restricciones)
6. [Índices](#6-índices)
7. [Disparadores y funciones](#7-disparadores-y-funciones)
8. [Reglas que garantiza la base de datos](#8-reglas-que-garantiza-la-base-de-datos)
9. [Migraciones y datos iniciales](#9-migraciones-y-datos-iniciales)
10. [Respaldo y restauración](#10-respaldo-y-restauración)

## 1. Convenciones

- Nombres de tablas y columnas en español, en `snake_case`.
- Claves primarias `UUID` generadas con `gen_random_uuid()` (extensión `pgcrypto`). Las visitas, las boletas, los pagos y los pedidos tienen además un número correlativo automático que forma su código visible (`VT-00001`, `CNX-000001`, `PG-00001`, `PD-00001`).
- Montos en pesos chilenos como enteros (`*_clp`), siempre mayores que 0.
- Fechas con zona horaria (`timestamptz`) y días sin hora (`date`). La agenda se calcula en la zona `America/Santiago`.
- Correos como `CITEXT`: no distinguen mayúsculas.
- Las tablas con `actualizado_en` lo mantienen con un disparador, no el código de la aplicación.
- Ningún dato de negocio se borra: un pago se anula o se marca como fraude, y toda acción relevante queda en `auditoria`.

## 2. Diagrama entidad-relación

![Diagrama entidad-relación de las doce tablas del modelo](diagramas/05_er.png)

Fuente editable: [`diagramas/fuentes/05_er.dot`](diagramas/fuentes/05_er.dot). Las relaciones principales:

- Un **usuario** puede ser el titular de la cuenta de un **cliente** (relación 1 a 0..1) o el **técnico** asignado a muchas **visitas**.
- Un **cliente** tiene un **plan**, muchas **visitas**, muchas **boletas** (una por mes) y muchos **pagos**.
- Un **pago** cubre una o varias **boletas** a través de `pago_boletas`, y puede apoyarse en un **comprobante**.
- Un **producto** del catálogo puede estar en muchos **pedidos** a través de `pedido_items`; un **cliente** hace muchos **pedidos** y un **administrador** los cambia de estado.
- `auditoria` apunta al usuario que hizo cada acción.

## 3. Tablas y columnas

`Nulo` indica si la columna admite valores nulos. Las columnas sin valor por defecto deben informarse al insertar.

### 3.1 `usuarios`

Personas que inician sesión: administradores, técnicos y clientes.

**Historias:** HU-01 · **Migración:** 001 · **Columnas:** 11

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `correo` | `citext` | no | — | Correo de acceso. `CITEXT`: no distingue mayúsculas y es único. |
| `clave_hash` | `text` | no | — | Hash de la clave con scrypt: `scrypt$<sal en hex>$<hash en hex>` (sal de 16 bytes, hash de 64 bytes). Nunca se guarda la clave. |
| `rol` | `rol_usuario` | no | — | `administrador`, `tecnico` o `cliente`. |
| `nombre` | `text` | no | — | Nombre para mostrar. |
| `activo` | `boolean` | no | `true` | Si es falso, no puede iniciar sesión ni recibir visitas. |
| `intentos_fallidos` | `smallint` | no | `0` | Claves incorrectas seguidas; al llegar a 5 se bloquea la cuenta. |
| `bloqueado_hasta` | `timestamptz` | sí | — | Fin del bloqueo temporal (15 minutos) o nulo. |
| `ultimo_acceso` | `timestamptz` | sí | — | Último inicio de sesión correcto. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (la mantiene un disparador). |

Restricciones de la tabla: `usuarios_pkey` (clave primaria), `usuarios_correo_key` (única).

### 3.2 `planes`

Catálogo de planes de internet (nombre, velocidad y precio mensual).

**Historias:** HU-03, HU-12 · **Migración:** 001 · **Columnas:** 6

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `nombre` | `text` | no | — | Nombre comercial del plan (único). |
| `velocidad_mbps` | `integer` | no | — | Velocidad en Mbps (mayor que 0). |
| `precio_clp` | `integer` | no | — | Precio mensual en pesos chilenos (mayor que 0). |
| `activo` | `boolean` | no | `true` | Si es falso, el plan no aparece en el catálogo (`GET /planes`). |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |

Restricciones de la tabla: `planes_precio_clp_check` (check), `planes_velocidad_mbps_check` (check), `planes_pkey` (clave primaria), `planes_nombre_key` (única).

### 3.3 `clientes`

Clientes del proveedor: datos de contacto, plan contratado y estado del servicio. Un cliente puede tener una cuenta de usuario para entrar al portal.

**Historias:** HU-03, HU-04 · **Migración:** 001 · **Columnas:** 14

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `usuario_id` | `uuid` | sí | — | Cuenta de acceso al portal; opcional y única. Si se borra el usuario queda nula. |
| `rut` | `text` | no | — | RUT sin puntos y con guion (`12456789-0`); formato validado y único. |
| `nombre` | `text` | no | — | Nombre completo. |
| `telefono` | `text` | sí | — | Teléfono de contacto (opcional). |
| `correo` | `citext` | sí | — | Correo de contacto (opcional). `CITEXT`. |
| `direccion` | `text` | no | — | Dirección del servicio. |
| `comuna` | `text` | no | — | Comuna del servicio. |
| `plan_id` | `uuid` | sí | — | Plan contratado (opcional hasta asignarlo). |
| `estado_servicio` | `estado_servicio` | no | `'activo'` | `activo` o `cortado`. |
| `estado_cambiado_por` | `uuid` | sí | — | Usuario que cortó o reactivó el servicio por última vez (RF-06). |
| `estado_cambiado_en` | `timestamptz` | sí | — | Fecha de ese último cambio (RF-06). |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |

Restricciones de la tabla: `clientes_rut_check` (check), `clientes_estado_cambiado_por_fkey` (clave foránea), `clientes_plan_id_fkey` (clave foránea), `clientes_usuario_id_fkey` (clave foránea), `clientes_pkey` (clave primaria), `clientes_rut_key` (única), `clientes_usuario_id_key` (única).

### 3.4 `visitas`

Visitas técnicas solicitadas por los clientes y confirmadas por el administrador, con su técnico y su horario. El técnico la cierra con una nota y el cliente o el administrador pueden cancelarla.

**Historias:** HU-07, HU-08, HU-09, M-01, M-02 · **Migración:** 001 y 004 · **Columnas:** 15

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `numero` | `bigint` | no | — | Número correlativo automático; da el código visible `VT-00001`. |
| `cliente_id` | `uuid` | no | — | Cliente que solicita la visita. Si se borra el cliente, se borran sus visitas. |
| `tecnico_id` | `uuid` | sí | — | Técnico asignado; se define al confirmar. |
| `tipo` | `tipo_visita` | no | — | `instalacion`, `soporte` o `mantencion`. |
| `motivo` | `text` | no | — | Descripción breve del motivo. |
| `inicio` | `timestamptz` | no | — | Inicio de la visita, con zona horaria. |
| `fin` | `timestamptz` | no | — | Fin de la visita (una hora después del inicio); debe ser posterior al inicio. |
| `estado` | `estado_visita` | no | `'solicitada'` | `solicitada`, `confirmada`, `realizada` o `cancelada`. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |
| `nota_tecnico` | `text` | sí | — | Nota del técnico al cerrar la visita (5 a 500 caracteres); solo existe en visitas realizadas (M-01). |
| `realizada_en` | `timestamptz` | sí | — | Fecha en que el técnico la marcó como realizada; solo con estado `realizada`. |
| `cancelada_en` | `timestamptz` | sí | — | Fecha de la cancelación; solo con estado `cancelada` (M-02). |
| `cancelada_por` | `uuid` | sí | — | Usuario que canceló la visita: el cliente o un administrador. |

Restricciones de la tabla: `visitas_cancelada_coherente` (check), `visitas_check` (check), `visitas_check1` (check), `visitas_nota_tecnico_check` (check), `visitas_realizada_coherente` (check), `visitas_cancelada_por_fkey` (clave foránea), `visitas_cliente_id_fkey` (clave foránea), `visitas_tecnico_id_fkey` (clave foránea), `visitas_pkey` (clave primaria), `visitas_numero_key` (única), `visitas_sin_cruce` (exclusión).

### 3.5 `boletas`

Boleta mensual de cada cliente: una por cliente y por mes.

**Historias:** HU-13, H2 · **Migración:** 001 y 003 · **Columnas:** 9

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `cliente_id` | `uuid` | no | — | Cliente al que se cobra. Si se borra el cliente, se borran sus boletas. |
| `periodo` | `date` | no | — | Primer día del mes que se cobra (`2026-12-01`); la restricción impide otro día. |
| `monto_clp` | `integer` | no | — | Monto en pesos chilenos (mayor que 0); se toma del precio del plan al generar la boleta. |
| `vencimiento` | `date` | no | — | Fecha de vencimiento (el día 10 del mes en las boletas que genera el sistema). |
| `estado` | `estado_boleta` | no | `'pendiente'` | `pendiente`, `pagada` o `vencida`. El portal calcula el vencimiento por fecha; `vencida` se guarda cuando se anula un pago de una boleta cuyo plazo ya pasó (y en los datos de demostración). |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |
| `numero` | `bigint` | no | — | Número correlativo automático; da el código visible `CNX-000001`, que el cliente escribe en la glosa de la transferencia. |

Restricciones de la tabla: `boletas_monto_clp_check` (check), `boletas_periodo_check` (check), `boletas_cliente_id_fkey` (clave foránea), `boletas_pkey` (clave primaria), `boletas_cliente_id_periodo_key` (única), `boletas_numero_key` (única).

### 3.6 `comprobantes`

Archivos que respaldan un pago (imagen o PDF de la transferencia, foto del recibo en efectivo), guardados dentro de la base.

**Historias:** HU-14, HU-15 · **Migración:** 003 · **Columnas:** 7

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `subido_por` | `uuid` | no | — | Usuario que subió el archivo. |
| `tipo` | `text` | no | — | `image/jpeg`, `image/png` o `application/pdf`. |
| `tamano_bytes` | `integer` | no | — | Tamaño del archivo: entre 1 byte y 5 MB (5.242.880 bytes). |
| `hash_sha256` | `char(64)` | no | — | Huella SHA-256 del contenido, en hexadecimal (64 caracteres). |
| `contenido` | `bytea` | no | — | El archivo en binario (`BYTEA`). No hay carpeta pública: solo la API lo entrega a quien tiene permiso, y el respaldo de la base lo incluye. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de subida. |

Restricciones de la tabla: `comprobantes_tamano_bytes_check` (check), `comprobantes_tipo_check` (check), `comprobantes_subido_por_fkey` (clave foránea), `comprobantes_pkey` (clave primaria).

### 3.7 `pagos`

Pagos manuales de las boletas, por transferencia con comprobante o en efectivo con recibo. Nunca se borran.

**Historias:** HU-14, HU-15 · **Migración:** 003 · **Columnas:** 18

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `folio` | `bigint` | no | — | Número correlativo automático; da el código visible `PG-00001`. |
| `cliente_id` | `uuid` | no | — | Cliente que paga. |
| `metodo` | `metodo_pago` | no | — | `transferencia` o `efectivo`. |
| `estado` | `estado_pago` | no | — | `en_revision`, `por_rendir`, `aprobado`, `rechazado`, `anulado` o `fraude`. Solo cambia por las transiciones permitidas (ver PAGOS.md). |
| `monto_clp` | `integer` | no | — | Monto pagado; siempre igual a la suma de sus boletas (lo calcula y exige el servidor). |
| `fecha_pago` | `date` | no | — | Día en que se hizo la transferencia o el cobro (no el de la revisión). |
| `nro_operacion` | `text` | sí | — | Transferencia: número de operación del banco, en mayúsculas. |
| `banco_origen` | `text` | sí | — | Transferencia: banco desde el que se transfirió. |
| `folio_recibo` | `text` | sí | — | Efectivo: folio del recibo en papel, en mayúsculas; no se repite nunca. |
| `comprobante_id` | `uuid` | sí | — | Archivo que respalda el pago. Obligatorio en transferencias; opcional en efectivo. |
| `comprobante_hash` | `char(64)` | sí | — | Copia del hash SHA-256 del comprobante, para impedir que se reutilice en otro pago. |
| `registrado_por` | `uuid` | no | — | Quien lo registró: el cliente (transferencia) o quien recibió el efectivo. |
| `revisado_por` | `uuid` | sí | — | Administrador que lo aprobó, rechazó, anuló o marcó como fraude. |
| `revisado_en` | `timestamptz` | sí | — | Fecha de esa revisión. |
| `motivo` | `text` | sí | — | Explicación obligatoria al rechazar, anular o marcar como fraude. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |

Restricciones de la tabla: `pagos_datos_efectivo` (check), `pagos_datos_transferencia` (check), `pagos_monto_clp_check` (check), `pagos_motivo_obligatorio` (check), `pagos_por_rendir_solo_efectivo` (check), `pagos_revision_registrada` (check), `pagos_cliente_id_fkey` (clave foránea), `pagos_comprobante_id_fkey` (clave foránea), `pagos_registrado_por_fkey` (clave foránea), `pagos_revisado_por_fkey` (clave foránea), `pagos_pkey` (clave primaria), `pagos_folio_key` (única).

### 3.8 `pago_boletas`

Boletas que cubre cada pago. Una transferencia puede pagar varias boletas a la vez.

**Historias:** HU-14, HU-15 · **Migración:** 003 · **Columnas:** 4

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `pago_id` | `uuid` | no | — | Pago. Si se borrara el pago, se borrarían estas filas (en la práctica los pagos no se borran). |
| `boleta_id` | `uuid` | no | — | Boleta cubierta por el pago. |
| `monto_clp` | `integer` | no | — | Parte del pago que corresponde a esta boleta. |
| `vigente` | `boolean` | no | `true` | Verdadero mientras el pago esté en revisión, por rendir o aprobado; lo mantiene un disparador. Una boleta no puede tener dos filas vigentes. |

Restricciones de la tabla: `pago_boletas_monto_clp_check` (check), `pago_boletas_boleta_id_fkey` (clave foránea), `pago_boletas_pago_id_fkey` (clave foránea), `pago_boletas_pkey` (clave primaria).

### 3.9 `productos`

Catálogo de planes, servicios y equipos que el cliente puede pedir, con su precio y, si corresponde, una promoción. El administrador lo mantiene.

**Historias:** M-03 · **Migración:** 004 · **Columnas:** 10

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `nombre` | `text` | no | — | Nombre del producto (3 a 80 caracteres, único). |
| `descripcion` | `text` | no | — | Descripción para el cliente (5 a 300 caracteres). |
| `tipo` | `tipo_producto` | no | — | `servicio` (cambio de plan, traslado) o `equipo` (router, extensor, antena, cable). |
| `precio_clp` | `integer` | no | — | Precio normal en pesos chilenos (mayor que 0, hasta 10.000.000). |
| `precio_promocion_clp` | `integer` | sí | — | Precio de promoción; debe ser menor que el precio normal y va siempre junto con el texto de la promoción. |
| `promocion_texto` | `text` | sí | — | Texto de la promoción (3 a 60 caracteres), por ejemplo «Promoción de diciembre». |
| `activo` | `boolean` | no | `true` | Si es falso, el producto no se muestra al cliente ni se puede pedir; los pedidos anteriores lo conservan. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha de creación. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |

Restricciones de la tabla: `productos_descripcion_check` (check), `productos_nombre_check` (check), `productos_precio_clp_check` (check), `productos_precio_promocion_clp_check` (check), `productos_promocion_texto_check` (check), `productos_promocion_valida` (check), `productos_pkey` (clave primaria), `productos_nombre_key` (única).

### 3.10 `pedidos`

Pedidos de productos o servicios que hace el cliente y que el administrador debe confirmar, despachar y entregar. No hay pago en línea: se coordina con CONEXSUR.

**Historias:** M-04 · **Migración:** 004 · **Columnas:** 15

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | Identificador único (UUID). |
| `numero` | `bigint` | no | — | Número correlativo automático; da el código visible `PD-00001`. |
| `cliente_id` | `uuid` | no | — | Cliente que hace el pedido. Si se borra el cliente, se borran sus pedidos. |
| `estado` | `estado_pedido` | no | `'solicitado'` | `solicitado`, `confirmado`, `despachado`, `entregado` o `cancelado`. Solo cambia por las transiciones permitidas. |
| `direccion_entrega` | `text` | no | — | Dirección de entrega o de instalación; se copia de la del cliente al pedir. |
| `comentario` | `text` | sí | — | Comentario opcional del cliente (hasta 300 caracteres). |
| `total_clp` | `integer` | no | — | Total en pesos chilenos (mayor que 0); lo calcula el servidor con el precio vigente, promoción incluida. |
| `nota_admin` | `text` | sí | — | Mensaje del administrador al cliente (3 a 300 caracteres); obligatorio al cancelar desde la administración. |
| `cambiado_por` | `uuid` | sí | — | Usuario que hizo el último cambio de estado. |
| `confirmado_en` | `timestamptz` | sí | — | Fecha en que se confirmó. |
| `despachado_en` | `timestamptz` | sí | — | Fecha en que se marcó en camino. |
| `entregado_en` | `timestamptz` | sí | — | Fecha de entrega. |
| `cancelado_en` | `timestamptz` | sí | — | Fecha de cancelación. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha del pedido. |
| `actualizado_en` | `timestamptz` | no | `now()` | Última modificación (disparador). |

Restricciones de la tabla: `pedidos_comentario_check` (check), `pedidos_nota_admin_check` (check), `pedidos_total_clp_check` (check), `pedidos_cambiado_por_fkey` (clave foránea), `pedidos_cliente_id_fkey` (clave foránea), `pedidos_pkey` (clave primaria), `pedidos_numero_key` (única).

### 3.11 `pedido_items`

Productos de cada pedido, con la cantidad y una copia del nombre y del precio al momento de pedir.

**Historias:** M-04 · **Migración:** 004 · **Columnas:** 5

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `pedido_id` | `uuid` | no | — | Pedido al que pertenece. Si se borra el pedido, se borran sus filas. |
| `producto_id` | `uuid` | no | — | Producto pedido. Un producto aparece una sola vez por pedido. |
| `nombre` | `text` | no | — | Copia del nombre del producto al momento de pedir. |
| `cantidad` | `integer` | no | — | Unidades, de 1 a 5. |
| `precio_unitario_clp` | `integer` | no | — | Copia del precio unitario al momento de pedir (el de promoción, si había); no cambia si después se edita el producto. |

Restricciones de la tabla: `pedido_items_cantidad_check` (check), `pedido_items_precio_unitario_clp_check` (check), `pedido_items_pedido_id_fkey` (clave foránea), `pedido_items_producto_id_fkey` (clave foránea), `pedido_items_pkey` (clave primaria).

### 3.12 `auditoria`

Registro de quién hizo qué y cuándo. Solo se agrega, nunca se modifica.

**Historias:** RNF de seguridad · **Migración:** 001 · **Columnas:** 8

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `id` | `bigint` | no | `secuencia` | Número correlativo (`BIGSERIAL`). |
| `usuario_id` | `uuid` | sí | — | Quién hizo la acción; nulo si no hubo sesión (por ejemplo, un intento de acceso fallido). |
| `accion` | `text` | no | — | Qué se hizo, por ejemplo `pago.aprobar`, `auth.login_fallido` o `cliente.cambiar_estado`. |
| `entidad` | `text` | no | — | Tipo de objeto afectado: `usuario`, `cliente`, `visita`, `boleta`, `pago`, `comprobante`, `producto` o `pedido`. |
| `entidad_id` | `text` | sí | — | Identificador del objeto afectado (texto). |
| `detalle` | `jsonb` | sí | — | Datos adicionales en JSON (por ejemplo, el estado anterior y el nuevo de un pago). |
| `ip` | `inet` | sí | — | Dirección IP de origen (`INET`), cuando se conoce. |
| `creado_en` | `timestamptz` | no | `now()` | Fecha del registro. |

Restricciones de la tabla: `auditoria_usuario_id_fkey` (clave foránea), `auditoria_pkey` (clave primaria).

### 3.13 `migraciones`

Control interno del script `npm run migrar`: qué archivos SQL ya se aplicaron.

**Historias:** — · **Migración:** creada por el script · **Columnas:** 2

| Columna | Tipo | Nulo | Por defecto | Descripción |
|---|---|:-:|---|---|
| `archivo` | `text` | no | — | Nombre del archivo SQL aplicado (por ejemplo `003_pagos_manuales.sql`). |
| `aplicada_en` | `timestamptz` | no | `now()` | Fecha en que se aplicó. |

Restricciones de la tabla: `migraciones_pkey` (clave primaria).

## 4. Tipos enumerados

| Tipo | Valores | Se usa en |
|---|---|---|
| `estado_boleta` | `pendiente`, `pagada`, `vencida` | `boletas.estado` |
| `estado_pago` | `en_revision`, `por_rendir`, `aprobado`, `rechazado`, `anulado`, `fraude` | `pagos.estado` |
| `estado_pedido` | `solicitado`, `confirmado`, `despachado`, `entregado`, `cancelado` | `pedidos.estado` |
| `estado_servicio` | `activo`, `cortado` | `clientes.estado_servicio` |
| `estado_visita` | `solicitada`, `confirmada`, `realizada`, `cancelada` | `visitas.estado` |
| `metodo_pago` | `transferencia`, `efectivo` | `pagos.metodo` |
| `rol_usuario` | `administrador`, `tecnico`, `cliente` | `usuarios.rol` |
| `tipo_producto` | `equipo`, `servicio` | `productos.tipo` |
| `tipo_visita` | `instalacion`, `soporte`, `mantencion` | `visitas.tipo` |

El tipo `estado_pago` de la migración 001 (`iniciado`, `pendiente`, `aprobado`, `rechazado`, `cancelado`) correspondía al diseño con Mercado Pago; la migración 003 lo reemplazó por los seis estados actuales.

## 5. Restricciones

Las 73 restricciones del catálogo, agrupadas por tipo: 13 clave primaria, 19 clave foránea, 10 única, 30 check, 1 exclusión. Las claves primarias y únicas se listan en la sección de cada tabla; aquí van las que expresan reglas de negocio y las claves foráneas.

### 5.1 Reglas de negocio (CHECK y exclusión)

| Tabla | Restricción | Tipo | Regla |
|---|---|---|---|
| `boletas` | `boletas_monto_clp_check` | CHECK | El monto de la boleta es mayor que 0. |
| `boletas` | `boletas_periodo_check` | CHECK | El periodo es siempre el primer día del mes. |
| `boletas` | `boletas_cliente_id_periodo_key` | Única | Un cliente no puede tener dos boletas del mismo mes. |
| `clientes` | `clientes_rut_check` | CHECK | El RUT tiene 7 u 8 dígitos, guion y dígito verificador (0-9 o K). |
| `comprobantes` | `comprobantes_tamano_bytes_check` | CHECK | El archivo pesa entre 1 byte y 5 MB. |
| `comprobantes` | `comprobantes_tipo_check` | CHECK | Solo JPG, PNG o PDF. |
| `pago_boletas` | `pago_boletas_monto_clp_check` | CHECK | El monto asignado a la boleta es mayor que 0. |
| `pagos` | `pagos_datos_efectivo` | CHECK | Un pago en efectivo exige el folio del recibo. |
| `pagos` | `pagos_datos_transferencia` | CHECK | Una transferencia exige número de operación, banco, comprobante y su hash. |
| `pagos` | `pagos_monto_clp_check` | CHECK | El monto del pago es mayor que 0. |
| `pagos` | `pagos_motivo_obligatorio` | CHECK | Rechazar, anular o marcar como fraude exige un motivo no vacío. |
| `pagos` | `pagos_por_rendir_solo_efectivo` | CHECK | Solo un pago en efectivo puede estar «por rendir». |
| `pagos` | `pagos_revision_registrada` | CHECK | Un pago ya revisado (aprobado, rechazado, anulado o fraude) exige quién y cuándo lo revisó. |
| `pedido_items` | `pedido_items_cantidad_check` | CHECK | Cada producto se pide en cantidad de 1 a 5. |
| `pedido_items` | `pedido_items_precio_unitario_clp_check` | CHECK | El precio unitario guardado es mayor que 0. |
| `pedidos` | `pedidos_comentario_check` | CHECK | El comentario tiene hasta 300 caracteres. |
| `pedidos` | `pedidos_nota_admin_check` | CHECK | El mensaje del administrador tiene entre 3 y 300 caracteres. |
| `pedidos` | `pedidos_total_clp_check` | CHECK | El total del pedido es mayor que 0. |
| `planes` | `planes_precio_clp_check` | CHECK | El precio del plan es mayor que 0. |
| `planes` | `planes_velocidad_mbps_check` | CHECK | La velocidad del plan es mayor que 0. |
| `productos` | `productos_descripcion_check` | CHECK | La descripción tiene entre 5 y 300 caracteres. |
| `productos` | `productos_nombre_check` | CHECK | El nombre tiene entre 3 y 80 caracteres. |
| `productos` | `productos_precio_clp_check` | CHECK | El precio es mayor que 0 y no supera 10.000.000. |
| `productos` | `productos_precio_promocion_clp_check` | CHECK | El precio de promoción es mayor que 0. |
| `productos` | `productos_promocion_texto_check` | CHECK | El texto de la promoción tiene entre 3 y 60 caracteres. |
| `productos` | `productos_promocion_valida` | CHECK | El precio y el texto de la promoción van juntos o ninguno, y el precio de promoción es menor que el normal. |
| `visitas` | `visitas_cancelada_coherente` | CHECK | Solo una visita en estado cancelada tiene fecha de cancelación. |
| `visitas` | `visitas_check` | CHECK | El fin de la visita es posterior a su inicio. |
| `visitas` | `visitas_check1` | CHECK | Una visita confirmada o realizada exige técnico asignado. |
| `visitas` | `visitas_nota_tecnico_check` | CHECK | La nota del técnico tiene entre 5 y 500 caracteres. |
| `visitas` | `visitas_realizada_coherente` | CHECK | Solo una visita en estado realizada tiene fecha de realización. |
| `visitas` | `visitas_sin_cruce` | Exclusión | Un técnico no puede tener dos visitas confirmadas que se superpongan (RF-11). Es una restricción de exclusión con índice GiST sobre el técnico y el rango de tiempo; protege incluso ante dos confirmaciones simultáneas. |

### 5.2 Claves foráneas

| Tabla | Restricción | Definición |
|---|---|---|
| `auditoria` | `auditoria_usuario_id_fkey` | `(usuario_id) REFERENCES usuarios(id)` |
| `boletas` | `boletas_cliente_id_fkey` | `(cliente_id) REFERENCES clientes(id) ON DELETE CASCADE` |
| `clientes` | `clientes_estado_cambiado_por_fkey` | `(estado_cambiado_por) REFERENCES usuarios(id)` |
| `clientes` | `clientes_plan_id_fkey` | `(plan_id) REFERENCES planes(id)` |
| `clientes` | `clientes_usuario_id_fkey` | `(usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL` |
| `comprobantes` | `comprobantes_subido_por_fkey` | `(subido_por) REFERENCES usuarios(id)` |
| `pago_boletas` | `pago_boletas_boleta_id_fkey` | `(boleta_id) REFERENCES boletas(id)` |
| `pago_boletas` | `pago_boletas_pago_id_fkey` | `(pago_id) REFERENCES pagos(id) ON DELETE CASCADE` |
| `pagos` | `pagos_cliente_id_fkey` | `(cliente_id) REFERENCES clientes(id)` |
| `pagos` | `pagos_comprobante_id_fkey` | `(comprobante_id) REFERENCES comprobantes(id)` |
| `pagos` | `pagos_registrado_por_fkey` | `(registrado_por) REFERENCES usuarios(id)` |
| `pagos` | `pagos_revisado_por_fkey` | `(revisado_por) REFERENCES usuarios(id)` |
| `pedido_items` | `pedido_items_pedido_id_fkey` | `(pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE` |
| `pedido_items` | `pedido_items_producto_id_fkey` | `(producto_id) REFERENCES productos(id)` |
| `pedidos` | `pedidos_cambiado_por_fkey` | `(cambiado_por) REFERENCES usuarios(id)` |
| `pedidos` | `pedidos_cliente_id_fkey` | `(cliente_id) REFERENCES clientes(id) ON DELETE CASCADE` |
| `visitas` | `visitas_cancelada_por_fkey` | `(cancelada_por) REFERENCES usuarios(id)` |
| `visitas` | `visitas_cliente_id_fkey` | `(cliente_id) REFERENCES clientes(id) ON DELETE CASCADE` |
| `visitas` | `visitas_tecnico_id_fkey` | `(tecnico_id) REFERENCES usuarios(id)` |

Solo seis claves foráneas tienen una acción en cascada: al borrar un cliente se borran sus visitas, sus boletas y sus pedidos, y al borrar un pedido se borran sus filas de `pedido_items` (`ON DELETE CASCADE`), al borrar un usuario el cliente asociado queda sin cuenta (`ON DELETE SET NULL`), y las filas de `pago_boletas` siguen al pago. En la práctica el sistema no borra clientes ni pagos.

## 6. Índices

Los 40 índices incluyen los de las claves primarias y de las restricciones únicas. Los que se crearon a propósito son estos:

| Tabla | Índice | Definición | Para qué sirve |
|---|---|---|---|
| `auditoria` | `idx_auditoria_entidad` | `btree (entidad, entidad_id)` | Buscar el historial de un objeto (por ejemplo, todo lo ocurrido con un pago). |
| `boletas` | `idx_boletas_estado` | `btree (cliente_id, estado)` | Listar las boletas de un cliente según su estado. |
| `clientes` | `idx_clientes_nombre` | `btree (lower(nombre))` | Buscar clientes por nombre sin distinguir mayúsculas. |
| `clientes` | `idx_clientes_plan` | `btree (plan_id)` | Unir clientes con su plan. |
| `comprobantes` | `idx_comprobantes_hash` | `btree (hash_sha256)` | Buscar un comprobante por su huella. |
| `pago_boletas` | `uq_boleta_pago_vigente` | `único · btree (boleta_id) WHERE vigente` | Regla: una boleta tiene como máximo un pago vigente (en revisión, por rendir o aprobado). |
| `pagos` | `idx_pagos_cliente` | `btree (cliente_id, creado_en DESC)` | Pagos de un cliente, del más reciente al más antiguo. |
| `pagos` | `idx_pagos_estado` | `btree (estado, creado_en DESC)` | Cola de pagos por revisar, filtrada por estado y ordenada por fecha. |
| `pagos` | `uq_pagos_comprobante` | `único · btree (comprobante_hash) WHERE ((comprobante_hash IS NOT NULL) AND (estado = ANY (ARRAY['en_revision', 'por_rendir', 'aprobado', 'fraude'])))` | Regla: un comprobante (por su hash) no se reutiliza mientras el pago siga vivo. |
| `pagos` | `uq_pagos_folio_recibo` | `único · btree (folio_recibo) WHERE (metodo = 'efectivo')` | Regla: el folio de un recibo en efectivo no se repite, ni siquiera si el pago se anula. |
| `pagos` | `uq_pagos_operacion` | `único · btree (lower(banco_origen), nro_operacion) WHERE ((metodo = 'transferencia') AND (estado = ANY (ARRAY['en_revision', 'aprobado', 'fraude'])))` | Regla: un número de operación (por banco) no se reutiliza mientras el pago siga vivo. |
| `pedidos` | `idx_pedidos_cliente` | `btree (cliente_id, creado_en DESC)` | Pedidos de un cliente, del más reciente al más antiguo. |
| `pedidos` | `idx_pedidos_estado` | `btree (estado, creado_en)` | Cola de pedidos del administrador, filtrada por estado. |
| `productos` | `idx_productos_activos` | `btree (tipo, nombre) WHERE activo` | Listar el catálogo visible para el cliente. |
| `visitas` | `idx_visitas_cliente` | `btree (cliente_id)` | Visitas de un cliente. |
| `visitas` | `idx_visitas_inicio` | `btree (inicio)` | Calendario semanal: visitas dentro de un rango de fechas. |
| `visitas` | `visitas_sin_cruce` | `gist (tecnico_id, tstzrange(inicio, fin)) WHERE (estado = 'confirmada')` | Respaldo de la restricción de exclusión de la agenda. |

Los cuatro índices únicos con `WHERE` (`uq_pagos_operacion`, `uq_pagos_comprobante`, `uq_pagos_folio_recibo` y `uq_boleta_pago_vigente`) son índices parciales: la regla de unicidad solo se aplica a los pagos que siguen vivos. Así un pago rechazado libera su número de operación y su comprobante para que el cliente pueda reenviarlos corregidos.

## 7. Disparadores y funciones

| Tabla | Disparador | Momento | Función | Qué hace |
|---|---|---|---|---|
| `boletas` | `trg_boletas_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `clientes` | `trg_clientes_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `pagos` | `trg_pagos_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `pagos` | `trg_pagos_transicion` | BEFORE UPDATE | `fn_validar_transicion_pago` | Rechaza una transición de estado que no esté permitida (error `23514`). |
| `pagos` | `trg_pagos_vigencia` | AFTER UPDATE | `fn_sincronizar_vigencia_pago` | Mantiene `pago_boletas.vigente`: verdadero mientras el pago está en revisión, por rendir o aprobado; falso si se rechaza, anula o se marca como fraude. |
| `pedidos` | `trg_pedidos_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `pedidos` | `trg_pedidos_transicion` | BEFORE UPDATE | `fn_validar_transicion_pedido` | Rechaza una transición de estado de pedido no permitida (error `23514`). |
| `productos` | `trg_productos_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `usuarios` | `trg_usuarios_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `visitas` | `trg_visitas_fecha` | BEFORE UPDATE | `fn_actualizar_fecha` | Actualiza `actualizado_en`. |
| `visitas` | `trg_visitas_transicion` | BEFORE UPDATE | `fn_validar_transicion_visita` | Rechaza una transición de estado de visita no permitida (error `23514`). |

Funciones propias (PL/pgSQL): `fn_actualizar_fecha`, `fn_validar_transicion_pago`, `fn_sincronizar_vigencia_pago`, `fn_validar_transicion_visita` y `fn_validar_transicion_pedido`. Las demás funciones que muestra el catálogo pertenecen a las extensiones `pgcrypto`, `citext` y `btree_gist`.

Transiciones de estado de un pago que permite `fn_validar_transicion_pago`:

```text
en_revision -> aprobado | rechazado | fraude
por_rendir  -> aprobado | rechazado
aprobado    -> anulado | fraude
rechazado, anulado y fraude son finales
```

Transiciones de visitas (`fn_validar_transicion_visita`) y de pedidos (`fn_validar_transicion_pedido`):

```text
visita:  solicitada -> confirmada | cancelada
         confirmada -> realizada | cancelada
         realizada y cancelada son finales
pedido:  solicitado -> confirmado | cancelado
         confirmado -> despachado | cancelado
         despachado -> entregado
         entregado y cancelado son finales
```

## 8. Reglas que garantiza la base de datos

Estas reglas no dependen de que el código de la aplicación las cumpla: PostgreSQL las rechaza aunque la solicitud llegue por otra vía o dos solicitudes lleguen a la vez.

| Regla | Mecanismo |
|---|---|
| Un técnico no tiene dos visitas confirmadas que se crucen. | Restricción de exclusión `visitas_sin_cruce` (GiST) |
| Una visita confirmada o realizada tiene técnico; el fin es posterior al inicio. | CHECK `visitas_check1` y `visitas_check` |
| El RUT tiene formato válido y no se repite. | CHECK `clientes_rut_check` y única `clientes_rut_key` |
| Una boleta tiene monto positivo y no hay dos del mismo cliente y mes. | CHECK `boletas_monto_clp_check` y única `boletas_cliente_id_periodo_key` |
| Una transferencia exige comprobante, banco y número de operación; un efectivo exige folio. | CHECK `pagos_datos_transferencia` y `pagos_datos_efectivo` |
| Solo el efectivo puede estar «por rendir». | CHECK `pagos_por_rendir_solo_efectivo` |
| Rechazar, anular o marcar fraude exige motivo. | CHECK `pagos_motivo_obligatorio` |
| El comprobante es JPG, PNG o PDF y pesa hasta 5 MB. | CHECK `comprobantes_tipo_check` y `comprobantes_tamano_bytes_check` |
| Un número de operación no se reutiliza (por banco). | Índice único parcial `uq_pagos_operacion` |
| Un comprobante no se reutiliza (por hash). | Índice único parcial `uq_pagos_comprobante` |
| Una boleta tiene como máximo un pago vigente. | Índice único parcial `uq_boleta_pago_vigente` y disparador `trg_pagos_vigencia` |
| El folio de un recibo no se repite. | Índice único parcial `uq_pagos_folio_recibo` |
| El estado de un pago solo cambia por transiciones permitidas. | Disparador `trg_pagos_transicion` |
| El estado de una visita y el de un pedido solo cambian por transiciones permitidas. | Disparadores `trg_visitas_transicion` y `trg_pedidos_transicion` |
| La fecha de realización o de cancelación de una visita es coherente con su estado; la nota del técnico tiene 5 a 500 caracteres. | CHECK `visitas_realizada_coherente`, `visitas_cancelada_coherente` y `visitas_nota_tecnico_check` |
| La promoción de un producto es más barata que el precio normal y lleva su texto. | CHECK `productos_promocion_valida` |
| Un producto se pide de 1 a 5 unidades, una sola fila por producto y pedido. | CHECK `pedido_items_cantidad_check` y clave primaria (`pedido_id`, `producto_id`) |
| El nombre de un producto no se repite. | Única `productos_nombre_key` |

El script [`verificacion/restricciones_bd.sql`](verificacion/restricciones_bd.sql) intenta romper 16 de estas reglas y comprueba que PostgreSQL rechace cada intento; su salida está en [`verificacion/restricciones_bd_salida.txt`](verificacion/restricciones_bd_salida.txt). Las reglas de la migración 004 se prueban en `server/tests/visitas_cierre.test.js` y `server/tests/pedidos.test.js`, que intentan romperlas directamente en SQL. Los cuatro experimentos de concurrencia (seis clientes que reservan la última franja a la vez, dos confirmaciones simultáneas, dos transferencias por la misma boleta y dos aprobaciones del mismo pago) terminan siempre con un único éxito: ver [PRUEBAS.md](PRUEBAS.md).

## 9. Migraciones y datos iniciales

El script `npm run migrar` (`server/src/db/migrar.js`) aplica en orden los archivos de `server/db` que aún no figuren en la tabla `migraciones` y registra cada uno al terminar. Controla los archivos por nombre, no por contenido.

| Archivo | Contenido |
|---|---|
| `001_schema.sql` | Extensiones, tipos enumerados, `usuarios`, `planes`, `clientes`, `visitas`, `boletas`, `auditoria` y el diseño inicial de pagos con Mercado Pago (`pagos` y `eventos_mercadopago`). |
| `002_semilla.sql` | Los tres planes del catálogo (Fibra 300, 600 y 940), que sirven también en producción. |
| `003_pagos_manuales.sql` | Retira el diseño con Mercado Pago y crea `comprobantes`, el nuevo `pagos`, `pago_boletas`, el tipo `metodo_pago`, los seis estados de pago, los índices parciales y los disparadores. Agrega el número correlativo de `boletas`. |
| `004_pedidos_y_cierre_de_visitas.sql` | Agrega a `visitas` la nota del técnico y las fechas de cierre y cancelación con sus restricciones; crea `productos`, `pedidos` y `pedido_items`, los tipos `tipo_producto` y `estado_pedido`, y los disparadores que validan las transiciones de visitas y pedidos. |

Los datos de demostración (cuatro usuarios, ocho clientes, visitas de la semana, boletas, siete productos y cuatro pedidos) los carga `npm run semilla` (`server/src/db/semilla.js`), que se niega a ejecutarse con `NODE_ENV=production`. La clave de demostración es `Demo1234!` y solo existe en esos datos.

## 10. Respaldo y restauración

El servicio `respaldo` de Docker Compose guarda cada día una copia comprimida de la base (`pg_dump`) y conserva las 7 más recientes. Como los comprobantes se guardan en la base, el respaldo los incluye. La restauración se probó el 18 de noviembre de 2026 en una base vacía, con las mismas filas en las 10 tablas del modelo de entonces (`evidencias/respaldo_prueba_restauracion.txt`). Instrucciones en [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md).

## Documentos relacionados

- [ARQUITECTURA.md](ARQUITECTURA.md): decisiones de diseño, entre ellas las que explican por qué estas reglas viven en la base.
- [PAGOS.md](PAGOS.md): el modelo de pagos que implementan `pagos`, `pago_boletas` y `comprobantes`.
- [API.md](API.md): cómo se exponen estos datos.
