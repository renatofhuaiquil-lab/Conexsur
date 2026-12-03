# Referencia de la API

API REST de CONEXSUR. Describe los 43 endpoints del servidor (`server/src/modulos`), sus permisos, su entrada, sus respuestas y los errores que pueden devolver.

**Versión:** 2 de diciembre de 2026. **Estado:** verificada contra el código y contra respuestas reales de la API ejecutada en desarrollo con los datos de demostración. Los ejemplos de este documento salen de `docs/verificacion/ejemplos_api.json`, que genera el script `docs/verificacion/capturar_api.py` (ver [Cómo reproducir los ejemplos](#cómo-reproducir-los-ejemplos)). Las pruebas automáticas (93) ejercitan estos mismos endpoints contra una base PostgreSQL real; ver [PRUEBAS.md](PRUEBAS.md).

## Índice

1. [Convenciones](#1-convenciones)
2. [Sesión y seguridad](#2-sesión-y-seguridad)
3. [Errores](#3-errores)
4. [Paginación](#4-paginación)
5. [Permisos por rol](#5-permisos-por-rol)
6. [Endpoints](#6-endpoints): [Estado y sesión](#61-estado-y-sesión) · [Planes y técnicos](#62-planes-y-técnicos) · [Clientes](#63-clientes) · [Visitas técnicas](#64-visitas-técnicas) (con [cierre y cancelación](#641-cierre-y-cancelación-de-una-visita)) · [Portal del cliente](#65-portal-del-cliente) · [Resumen del administrador](#66-resumen-del-administrador) · [Boletas](#67-boletas) · [Pagos](#68-pagos) · [Catálogo de productos](#69-catálogo-de-productos) · [Pedidos](#610-pedidos)
7. [Cómo reproducir los ejemplos](#cómo-reproducir-los-ejemplos)

## 1. Convenciones

| Tema | Regla |
|---|---|
| Dirección base | Todas las rutas cuelgan de `/api`. En desarrollo: `http://localhost:3000/api`. Con Docker, Nginx entrega el cliente y reenvía `/api` a la API. |
| Formato | JSON en UTF-8, con nombres de campo en español y `camelCase`. La única excepción es la subida de un comprobante, que envía el archivo en binario (ver `POST /pagos/comprobantes`). |
| Identificadores | UUID para las entidades. Además, cada visita, boleta, pago y pedido tiene un código legible: `VT-00012`, `CNX-000001`, `PG-00001` y `PD-00001`. La glosa de la transferencia lleva el código de la boleta. |
| Fechas y horas | Las fechas viajan como `AAAA-MM-DD`; las marcas de tiempo, en ISO 8601 UTC (`2026-12-01T23:31:40.694Z`). Las franjas de visita (`09:00`) están en la zona `America/Santiago`. |
| Dinero | Pesos chilenos (CLP) como enteros, sin decimales (`19990`). |
| RUT | Se acepta con o sin puntos (`12.456.789-0`) y se guarda sin puntos y con guion (`12456789-0`). El dígito verificador se valida con módulo 11. |
| Métodos | `GET` lee; `POST` crea o ejecuta una acción; `PATCH` cambia un estado. No hay `DELETE`: ningún dato de negocio se borra (un pago se anula o se marca como fraude, y queda en la auditoría). |
| Códigos de éxito | `200` lectura o acción; `201` creación; `204` sin contenido (cierre de sesión). |

## 2. Sesión y seguridad

- **Cookie de sesión.** `POST /auth/login` entrega un JWT firmado con HS256 en la cookie `sesion` con los atributos `HttpOnly`, `SameSite=Strict` y, solo en producción, `Secure`. Dura 8 horas (`JWT_EXPIRA_HORAS`). El navegador la envía solo; el JavaScript de la página no puede leerla.
- **Producción exige HTTPS.** Como la cookie lleva `Secure` en producción, el navegador no la guarda si el sitio se abre por HTTP y el inicio de sesión no funciona. Ver [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md).
- **Roles.** `administrador`, `tecnico` y `cliente`. El servidor comprueba el rol en cada ruta (middleware `autorizar`); ocultar una pantalla en el cliente no es una medida de seguridad.
- **Verificación de origen.** En los métodos que modifican datos (`POST`, `PATCH`), si la solicitud trae la cabecera `Origin` y no coincide con `ORIGEN_CLIENTE`, la API responde `403` («Origen no permitido»). Es una defensa adicional contra CSRF que se suma a `SameSite=Strict`. Una solicitud sin cabecera `Origin` (por ejemplo, desde `curl`) no se rechaza por este motivo: la protección real es la cookie.
- **Límites.**

  | Límite | Valor |
  |---|---|
  | Intentos de inicio de sesión por IP | 30 cada 15 minutos (`429 DEMASIADAS_SOLICITUDES`) |
  | Bloqueo de la cuenta | 15 minutos tras 5 claves incorrectas seguidas (`429 BLOQUEADO`) |
  | Subidas de comprobantes por IP | 30 cada 15 minutos (`429 DEMASIADAS_SOLICITUDES`) |
  | Cuerpo JSON | 100 kB |
  | Comprobante | 5 MB (`413 ARCHIVO_GRANDE`); Nginx corta a los 6 MB |

- **Cabeceras.** `helmet` agrega las cabeceras de seguridad; `x-powered-by` está desactivado; CORS solo admite `ORIGEN_CLIENTE` con credenciales.
- **Auditoría.** Cada acción relevante deja un registro en la tabla `auditoria` (quién, qué, sobre qué entidad, detalle e IP): `auth.login`, `auth.login_fallido`, `auth.cuenta_bloqueada`, `cliente.crear`, `cliente.cambiar_estado`, `visita.solicitar`, `visita.confirmar`, `visita.realizar`, `visita.cancelar`, `boleta.generar`, `comprobante.subir`, `pago.reportar_transferencia`, `pago.registrar_efectivo`, `pago.aprobar`, `pago.rechazar`, `pago.anular`, `pago.fraude`, `producto.crear`, `producto.editar`, `pedido.crear`, `pedido.cancelar` y `pedido.cambiar_estado`.

## 3. Errores

Todos los errores tienen la misma forma. El mensaje es para mostrarlo al usuario y nunca incluye detalles internos (rutas de archivos, consultas SQL ni trazas).

```json
{ "error": { "codigo": "CONFLICTO", "mensaje": "Ya existe un cliente con ese RUT." } }
```

El campo `detalle` aparece solo en errores de validación y lista cada campo con su mensaje.

| HTTP | `codigo` | Cuándo ocurre |
|---|---|---|
| 400 | `VALIDACION` | Un campo no cumple el esquema (zod) o una regla de negocio de entrada, como un monto distinto al de la boleta, una fecha futura o un día sin atención. Trae `detalle` cuando la causa es un campo. |
| 400 | `JSON_INVALIDO` | El cuerpo no es JSON válido. |
| 401 | `NO_AUTENTICADO` | No hay sesión, la sesión expiró o las credenciales son incorrectas. El mensaje de credenciales es el mismo exista o no el correo. |
| 403 | `PROHIBIDO` | El rol no tiene permiso, el `Origin` no es el permitido o la cuenta no está asociada a un cliente. |
| 404 | `NO_ENCONTRADO` | El recurso o la ruta no existe. |
| 409 | `CONFLICTO` | La acción choca con el estado actual: RUT duplicado, cruce de horario del técnico, franja sin cupo, pago que no admite la acción, comprobante u operación ya usados, boleta ya pagada o con pago vigente. |
| 413 | `ARCHIVO_GRANDE` | El cuerpo supera el límite: un comprobante de más de 5 MB (o, en las rutas con JSON, un cuerpo de más de 100 kB). |
| 415 | `TIPO_NO_PERMITIDO` | El archivo no es JPG, PNG ni PDF, o su contenido real no corresponde al tipo declarado. |
| 429 | `BLOQUEADO` | La cuenta está bloqueada 15 minutos por intentos fallidos. |
| 429 | `DEMASIADAS_SOLICITUDES` | Se superó el límite de la IP (inicio de sesión o subida de archivos). |
| 500 | `ERROR_INTERNO` | Error no previsto. Se registra en el servidor; el cliente solo recibe un mensaje genérico. |

## 4. Paginación

Los listados de clientes y de pagos reciben `?pagina=1&porPagina=20` (por defecto 1 y 20; `porPagina` admite de 1 a 100) y devuelven, junto a la lista, el bloque `paginacion`:

```json
{ "paginacion": { "pagina": 1, "porPagina": 2, "total": 8, "paginas": 4 } }
```

Un valor fuera de rango responde `400 VALIDACION`. Las demás listas (planes, técnicos, visitas de una semana, boletas de un cliente) están acotadas por su propia naturaleza y no se paginan.

## 5. Permisos por rol

`✓` indica que el rol puede llamar al endpoint. «Sesión» significa cualquier usuario autenticado.

| Endpoint | Sin sesión | Cliente | Técnico | Administrador |
|---|:-:|:-:|:-:|:-:|
| `GET /salud` | ✓ | ✓ | ✓ | ✓ |
| `POST /auth/login` | ✓ | ✓ | ✓ | ✓ |
| `POST /auth/logout` | ✓ | ✓ | ✓ | ✓ |
| `GET /auth/me` |  | ✓ | ✓ | ✓ |
| `GET /planes` |  | ✓ | ✓ | ✓ |
| `GET /clientes` |  |  |  | ✓ |
| `POST /clientes` |  |  |  | ✓ |
| `GET /clientes/:id` |  |  |  | ✓ |
| `PATCH /clientes/:id/estado` |  |  |  | ✓ |
| `GET /tecnicos` |  |  |  | ✓ |
| `GET /visitas/disponibilidad` |  | ✓ |  | ✓ |
| `POST /visitas` |  | ✓ |  |  |
| `GET /visitas/mias` |  | ✓ |  |  |
| `GET /visitas` |  |  | ✓ | ✓ |
| `GET /visitas/pendientes` |  |  |  | ✓ |
| `PATCH /visitas/:id/confirmar` |  |  |  | ✓ |
| `GET /portal/inicio` |  | ✓ |  |  |
| `GET /portal/boletas` |  | ✓ |  |  |
| `GET /resumen` |  |  |  | ✓ |
| `POST /boletas/generar` |  |  |  | ✓ |
| `GET /boletas` |  |  | ✓ | ✓ |
| `GET /pagos/instrucciones` |  | ✓ |  |  |
| `GET /pagos/mios` |  | ✓ |  |  |
| `POST /pagos/comprobantes` |  | ✓ | ✓ | ✓ |
| `POST /pagos/transferencia` |  | ✓ |  |  |
| `POST /pagos/efectivo` |  |  | ✓ | ✓ |
| `GET /pagos` |  |  |  | ✓ |
| `GET /pagos/:id` |  |  |  | ✓ |
| `GET /pagos/:id/comprobante` (\*) |  | ✓ | ✓ | ✓ |
| `POST /pagos/:id/aprobar` |  |  |  | ✓ |
| `POST /pagos/:id/rechazar` |  |  |  | ✓ |
| `POST /pagos/:id/anular` |  |  |  | ✓ |
| `POST /pagos/:id/fraude` |  |  |  | ✓ |
| `PATCH /visitas/:id/realizar` |  |  | ✓ |  |
| `PATCH /visitas/:id/cancelar` |  | ✓ |  | ✓ |
| `GET /productos` |  | ✓ |  | ✓ |
| `POST /productos` |  |  |  | ✓ |
| `PATCH /productos/:id` |  |  |  | ✓ |
| `POST /pedidos` |  | ✓ |  |  |
| `GET /pedidos/mios` |  | ✓ |  |  |
| `PATCH /pedidos/:id/cancelar` |  | ✓ |  |  |
| `GET /pedidos` |  |  |  | ✓ |
| `PATCH /pedidos/:id/estado` |  |  |  | ✓ |

(\*) `GET /pagos/:id/comprobante` solo entrega el archivo al administrador, a quien registró el pago (por ejemplo, el técnico que cobró en efectivo) y al cliente dueño del pago; a cualquier otra sesión responde `403`.

## 6. Endpoints

En los ejemplos, las listas largas se recortaron a uno o dos elementos y, cuando se indica «campos seleccionados», se muestran solo los campos que cambian. El resto de los campos de un pago es igual al de [`GET /pagos/:id`](#get-pagosid).

### 6.1 Estado y sesión

### GET /salud

**Rol:** Público · **Historia:** —

Estado de la API y de la conexión a la base de datos.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | La API y la base de datos responden. |
| 500 | La base de datos no responde (`ERROR_INTERNO`). |

**Ejemplo**

```http
GET /api/salud
```

```http
HTTP 200
{"estado": "ok"}
```

### POST /auth/login

**Rol:** Público · **Historia:** HU-01

Inicia sesión y entrega la cookie httpOnly. Bloquea la cuenta 15 minutos tras 5 fallos; límite de 30 intentos por IP cada 15 minutos.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `correo` | texto | Obligatorio, correo válido, hasta 254 caracteres. No distingue mayúsculas. |
| `clave` | texto | Obligatorio, hasta 200 caracteres. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Sesión iniciada: devuelve el usuario y entrega la cookie `sesion`. |
| 400 | Correo o clave con formato inválido. |
| 401 | Correo o clave incorrectos (mismo mensaje exista o no el correo). |
| 429 | `BLOQUEADO` (cuenta bloqueada 15 minutos) o `DEMASIADAS_SOLICITUDES` (30 intentos por IP cada 15 minutos). |

**Ejemplo: sesión iniciada**

```http
POST /api/auth/login
Content-Type: application/json

{"correo": "admin@conexsur.cl", "clave": "Demo1234!"}
```

```http
HTTP 200
Set-Cookie: sesion=<JWT>; Max-Age=28800; Path=/; Expires=Wed, 02 Dec 2026 21:37:04 GMT; HttpOnly; SameSite=Strict

{
  "usuario": {
    "id": "3d4c7316-8369-47ee-9828-56ba63f0bad5",
    "nombre": "Andrea Contreras",
    "correo": "admin@conexsur.cl",
    "rol": "administrador"
  }
}
```

**Ejemplo: credenciales incorrectas**

```http
POST /api/auth/login
Content-Type: application/json

{"correo": "admin@conexsur.cl", "clave": "incorrecta"}
```

```http
HTTP 401
{"error": {"codigo": "NO_AUTENTICADO", "mensaje": "Correo o clave incorrectos."}}
```

### POST /auth/logout

**Rol:** Público · **Historia:** HU-01

Cierra la sesión.

**Respuestas**

| HTTP | Significado |
|---|---|
| 204 | Sesión cerrada: la cookie se borra. No requiere sesión previa. |

**Ejemplo**

```http
POST /api/auth/logout
```

```http
HTTP 204
Set-Cookie: sesion=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict

(sin cuerpo)
```

### GET /auth/me

**Rol:** Autenticado · **Historia:** HU-01

Devuelve el usuario de la sesión.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Usuario de la sesión. |
| 401 | Sin sesión o sesión vencida. |

**Ejemplo**

```http
GET /api/auth/me
```

```http
HTTP 200
{
  "usuario": {
    "id": "3d4c7316-8369-47ee-9828-56ba63f0bad5",
    "correo": "admin@conexsur.cl",
    "rol": "administrador",
    "nombre": "Andrea Contreras",
    "activo": true
  }
}
```

### 6.2 Planes y técnicos

### GET /planes

**Rol:** Autenticado · **Historia:** HU-03

Lista los planes activos.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Planes activos ordenados por precio. |
| 401 | Sin sesión. |

**Ejemplo**

```http
GET /api/planes
```

```http
HTTP 200
{
  "planes": [
    {
      "id": "fc3d6d23-58cd-4a35-8242-a3a0e33f7493",
      "nombre": "Fibra 300",
      "velocidadMbps": 300,
      "precioClp": 15990
    },
    {
      "id": "c52c80b5-a3e5-4606-84e7-fbd5974cd522",
      "nombre": "Fibra 600",
      "velocidadMbps": 600,
      "precioClp": 19990
    },
    {
      "id": "a6651dc9-edfe-43c2-ad3b-98d638ffab19",
      "nombre": "Fibra 940",
      "velocidadMbps": 940,
      "precioClp": 24990
    }
  ]
}
```

### GET /tecnicos

**Rol:** Administrador · **Historia:** HU-09

Lista los técnicos activos.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Técnicos activos ordenados por nombre. |
| 403 | El rol no es administrador. |

**Ejemplo**

```http
GET /api/tecnicos
```

```http
HTTP 200
{
  "tecnicos": [
    {"id": "6e4c3684-c58e-46a9-910b-f6e75e3417c1", "nombre": "Marcelo Díaz"},
    {"id": "1f472b18-dd47-4e51-acba-c5d68ba0afeb", "nombre": "Sofía Vargas"}
  ]
}
```

### 6.3 Clientes

### GET /clientes

**Rol:** Administrador · **Historia:** HU-04

Lista los clientes con plan y estado, en páginas de 20 (hasta 100).

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `pagina` | entero | 1 o más. Por defecto 1. |
| `porPagina` | entero | De 1 a 100. Por defecto 20. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Lista de clientes y bloque `paginacion`. |
| 400 | Parámetros de paginación inválidos. |
| 403 | El rol no es administrador. |

**Ejemplo: `GET /api/clientes?pagina=1&porPagina=2`**

```http
GET /api/clientes?pagina=1&porPagina=2
```

```http
HTTP 200
{
  "clientes": [
    {
      "id": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
      "rut": "12456789-0",
      "nombre": "Camila Rojas",
      "comuna": "Puerto Montt",
      "estadoServicio": "activo",
      "plan": "Fibra 600"
    },
    {
      "id": "9be5bf7c-cc8f-4fd1-9724-5ce5a7252a0b",
      "rut": "13567890-2",
      "nombre": "Carolina Muñoz",
      "comuna": "Castro",
      "estadoServicio": "activo",
      "plan": "Fibra 300"
    }
  ],
  "paginacion": {"pagina": 1, "porPagina": 2, "total": 8, "paginas": 4}
}
```

### POST /clientes

**Rol:** Administrador · **Historia:** HU-03

Registra un cliente; valida el RUT (módulo 11) y los duplicados.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `rut` | texto | Obligatorio. RUT válido (módulo 11); se normaliza a `12345678-5`. |
| `nombre` | texto | Obligatorio, 2 a 120 caracteres. |
| `telefono` | texto | Opcional, hasta 30 caracteres. |
| `correo` | texto | Opcional, correo válido. |
| `direccion` | texto | Obligatorio, 3 a 200 caracteres. |
| `comuna` | texto | Obligatorio, 2 a 80 caracteres. |
| `planId` | UUID | Opcional. Debe ser un plan existente. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Cliente creado; el servicio queda `activo`. |
| 400 | Campo inválido (con `detalle` por campo). |
| 409 | Ya existe un cliente con ese RUT, o el plan indicado no existe. |
| 403 | El rol no es administrador. |

**Ejemplo: cliente creado**

```http
POST /api/clientes
Content-Type: application/json

{
  "rut": "20111222-2",
  "nombre": "Marta Soto Pino",
  "telefono": "+56 9 5555 1234",
  "correo": "marta@correo.cl",
  "direccion": "Av. Costanera 100",
  "comuna": "Puerto Varas",
  "planId": "fc3d6d23-58cd-4a35-8242-a3a0e33f7493"
}
```

```http
HTTP 201
{
  "cliente": {
    "id": "697b39ea-2512-4f00-86c4-5bf122b432a6",
    "rut": "20111222-2",
    "nombre": "Marta Soto Pino",
    "comuna": "Puerto Varas",
    "estadoServicio": "activo"
  }
}
```

**Ejemplo: RUT duplicado**

```http
POST /api/clientes
Content-Type: application/json

{
  "rut": "20111222-2",
  "nombre": "Marta Soto Pino",
  "direccion": "Av. Costanera 100",
  "comuna": "Puerto Varas"
}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "Ya existe un cliente con ese RUT."}}
```

**Ejemplo: datos inválidos**

```http
POST /api/clientes
Content-Type: application/json

{"rut": "11.111.111-2", "nombre": "X", "direccion": "Av", "comuna": "P"}
```

```http
HTTP 400
{
  "error": {
    "codigo": "VALIDACION",
    "mensaje": "Datos inválidos.",
    "detalle": [
      {"campo": "rut", "mensaje": "RUT inválido."},
      {"campo": "nombre", "mensaje": "Too small: expected string to have >=2 characters"}
    ]
  }
}
```

### GET /clientes/:id

**Rol:** Administrador · **Historia:** HU-04

Ficha con plan, visitas y pagos.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Ficha del cliente con sus últimas visitas y pagos. |
| 400 | El identificador no es un UUID. |
| 404 | El cliente no existe. |

**Ejemplo**

```http
GET /api/clientes/697b39ea-2512-4f00-86c4-5bf122b432a6
```

```http
HTTP 200
{
  "cliente": {
    "id": "697b39ea-2512-4f00-86c4-5bf122b432a6",
    "rut": "20111222-2",
    "nombre": "Marta Soto Pino",
    "telefono": "+56 9 5555 1234",
    "correo": "marta@correo.cl",
    "direccion": "Av. Costanera 100",
    "comuna": "Puerto Varas",
    "estadoServicio": "activo",
    "estadoCambiadoEn": null,
    "estadoCambiadoPor": null,
    "planNombre": "Fibra 300",
    "planVelocidadMbps": 300,
    "planPrecioClp": 15990,
    "visitas": [],
    "pagos": []
  }
}
```

### PATCH /clientes/:id/estado

**Rol:** Administrador · **Historia:** HU-04

Corta o reactiva el servicio y registra quién y cuándo.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `estado` | texto | `activo` o `cortado`. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Estado actualizado; quedan registrados quién y cuándo (RF-06) y la auditoría. |
| 400 | Estado inválido. |
| 404 | El cliente no existe. |

**Ejemplo**

```http
PATCH /api/clientes/697b39ea-2512-4f00-86c4-5bf122b432a6/estado
Content-Type: application/json

{"estado": "cortado"}
```

```http
HTTP 200
{
  "cliente": {
    "id": "697b39ea-2512-4f00-86c4-5bf122b432a6",
    "estadoServicio": "cortado",
    "estadoCambiadoEn": "2026-12-02T13:37:04.296Z"
  }
}
```

### 6.4 Visitas técnicas

Las visitas duran 1 hora y se agendan de lunes a sábado en ocho franjas: 09:00, 10:00, 11:00, 12:00, 14:00, 15:00, 16:00 y 17:00. Una franja tiene cupo mientras las visitas de esa hora sean menos que los técnicos activos. Un cliente no puede tener dos visitas a la misma hora.

### GET /visitas/disponibilidad

**Rol:** Cliente y administrador · **Historia:** HU-07

Franjas libres de un día (lunes a sábado, 8 franjas de 1 hora).

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `fecha` | texto | Obligatorio, `AAAA-MM-DD`. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Franjas del día. Un domingo devuelve `cerrado: true` y ninguna franja. Una franja pasada o sin cupo viene con `disponible: false`. |
| 400 | Fecha inválida. |

**Ejemplo: `GET /api/visitas/disponibilidad?fecha=2026-12-02`**

```http
GET /api/visitas/disponibilidad?fecha=2026-12-03
```

```http
HTTP 200
{
  "fecha": "2026-12-03",
  "cerrado": false,
  "franjas": [{"hora": "09:00", "disponible": true}, {"hora": "10:00", "disponible": true}]
}
```

### POST /visitas

**Rol:** Cliente · **Historia:** HU-07

Solicita una visita (queda Pendiente) y devuelve su código VT.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `tipo` | texto | `instalacion`, `soporte` o `mantencion`. |
| `motivo` | texto | 5 a 300 caracteres. |
| `fecha` | texto | `AAAA-MM-DD`, un día de atención. |
| `hora` | texto | Una de las ocho franjas, futura. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Visita creada en estado `solicitada`, sin técnico. |
| 400 | Campo inválido, día sin atención u horario pasado. |
| 403 | La cuenta no está asociada a un cliente. |
| 409 | «Ya tienes una visita en ese horario» o «Ese horario ya no está disponible». Las reservas se serializan con un bloqueo transaccional para que dos solicitudes simultáneas no superen el cupo. |

**Ejemplo: visita solicitada**

```http
POST /api/visitas
Content-Type: application/json

{
  "tipo": "soporte",
  "motivo": "Internet lento por las tardes",
  "fecha": "2026-12-03",
  "hora": "10:00"
}
```

```http
HTTP 201
{
  "visita": {
    "id": "9e461600-872c-4d82-806c-e6ae6002839d",
    "codigo": "VT-00014",
    "tipo": "soporte",
    "motivo": "Internet lento por las tardes",
    "estado": "solicitada",
    "fecha": "2026-12-03",
    "horaInicio": "10:00",
    "horaFin": "11:00",
    "notaTecnico": null,
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "direccion": "Av. Angelmó 1520",
    "comuna": "Puerto Montt",
    "tecnicoId": null,
    "tecnicoNombre": null
  }
}
```

**Ejemplo: misma hora otra vez**

```http
POST /api/visitas
Content-Type: application/json

{
  "tipo": "soporte",
  "motivo": "Segundo intento misma hora",
  "fecha": "2026-12-03",
  "hora": "10:00"
}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "Ya tienes una visita en ese horario."}}
```

### GET /visitas/mias

**Rol:** Cliente · **Historia:** HU-07

Visitas del cliente.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visitas del cliente de la sesión. |

**Ejemplo**

```http
GET /api/visitas/mias
```

```http
HTTP 200
{
  "visitas": [
    {
      "id": "9e461600-872c-4d82-806c-e6ae6002839d",
      "codigo": "VT-00014",
      "tipo": "soporte",
      "motivo": "Internet lento por las tardes",
      "estado": "solicitada",
      "fecha": "2026-12-03",
      "horaInicio": "10:00",
      "horaFin": "11:00",
      "notaTecnico": null,
      "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
      "clienteNombre": "Camila Rojas",
      "direccion": "Av. Angelmó 1520",
      "comuna": "Puerto Montt",
      "tecnicoId": null,
      "tecnicoNombre": null
    }
  ]
}
```

### GET /visitas

**Rol:** Administrador y técnico · **Historia:** HU-08

Calendario de una semana; el técnico recibe solo sus visitas.

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `desde` | texto | `AAAA-MM-DD`. |
| `hasta` | texto | `AAAA-MM-DD`, no anterior a `desde`; el rango máximo es de 31 días. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visitas del rango. El administrador ve todas; el técnico, solo las asignadas a él (HU-08). |
| 400 | Rango inválido. |
| 403 | El rol es cliente. |

**Ejemplo: semana del administrador**

```http
GET /api/visitas?desde=2026-11-30&hasta=2026-12-05
```

```http
HTTP 200
{
  "visitas": [
    {
      "id": "fe89fed5-eb1c-4648-b2b5-416cd39b91b4",
      "codigo": "VT-00001",
      "tipo": "instalacion",
      "motivo": "Instalación de fibra óptica",
      "estado": "realizada",
      "fecha": "2026-11-30",
      "horaInicio": "09:00",
      "horaFin": "10:00",
      "notaTecnico": null,
      "clienteId": "cc4c975f-cfd8-45c3-8253-694402d57bd0",
      "clienteNombre": "Jorge Alarcón Mella",
      "direccion": "Los Notros 342",
      "comuna": "Osorno",
      "tecnicoId": "6e4c3684-c58e-46a9-910b-f6e75e3417c1",
      "tecnicoNombre": "Marcelo Díaz"
    }
  ]
}
```

### GET /visitas/pendientes

**Rol:** Administrador · **Historia:** HU-09

Solicitudes por confirmar.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visitas en estado `solicitada`, por confirmar. |

**Ejemplo**

```http
GET /api/visitas/pendientes
```

```http
HTTP 200
{
  "visitas": [
    {
      "id": "4ee5f16c-ea75-4684-aa93-8d77267e641e",
      "codigo": "VT-00006",
      "tipo": "soporte",
      "motivo": "Sin señal o internet lento",
      "estado": "solicitada",
      "fecha": "2026-12-02",
      "horaInicio": "12:00",
      "horaFin": "13:00",
      "notaTecnico": null,
      "clienteId": "78127b0d-15d5-42cb-8933-07b2f035439e",
      "clienteNombre": "Daniela Fuentes Paz",
      "direccion": "Av. Alemania 1900",
      "comuna": "Temuco",
      "tecnicoId": null,
      "tecnicoNombre": null
    }
  ]
}
```

### PATCH /visitas/:id/confirmar

**Rol:** Administrador · **Historia:** HU-09

Asigna un técnico y confirma; responde 409 si hay cruce de horario.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `tecnicoId` | UUID | Un técnico activo. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visita `confirmada` con su técnico. |
| 400 | El técnico no existe o está inactivo. |
| 404 | La visita no existe. |
| 409 | La visita ya no está pendiente, o el técnico ya tiene una visita confirmada que se cruza con ese horario. Lo detecta la restricción de exclusión `visitas_sin_cruce` de PostgreSQL, de modo que dos confirmaciones simultáneas no pueden pasar. |

**Ejemplo**

```http
PATCH /api/visitas/9e461600-872c-4d82-806c-e6ae6002839d/confirmar
Content-Type: application/json

{"tecnicoId": "6e4c3684-c58e-46a9-910b-f6e75e3417c1"}
```

```http
HTTP 200
{
  "visita": {
    "id": "9e461600-872c-4d82-806c-e6ae6002839d",
    "codigo": "VT-00014",
    "tipo": "soporte",
    "motivo": "Internet lento por las tardes",
    "estado": "confirmada",
    "fecha": "2026-12-03",
    "horaInicio": "10:00",
    "horaFin": "11:00",
    "notaTecnico": null,
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "direccion": "Av. Angelmó 1520",
    "comuna": "Puerto Montt",
    "tecnicoId": "6e4c3684-c58e-46a9-910b-f6e75e3417c1",
    "tecnicoNombre": "Marcelo Díaz"
  }
}
```

### 6.4.1 Cierre y cancelación de una visita

Estas dos acciones se agregaron después de las historias de usuario originales (mejoras M-01 y M-02). Una visita solo cambia de estado por las transiciones permitidas (`solicitada` a `confirmada` o `cancelada`; `confirmada` a `realizada` o `cancelada`); además lo exige un disparador de la base de datos.

### PATCH /visitas/:id/realizar

**Rol:** Técnico · **Historia:** M-01

El técnico asignado registra la visita como realizada con una nota de 5 a 500 caracteres. Solo si está confirmada y ya comenzó.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `nota` | texto | Obligatorio, 5 a 500 caracteres: qué se hizo en la visita. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visita `realizada`, con la nota y la fecha de cierre. |
| 400 | Nota ausente o fuera de rango. |
| 403 | El rol no es técnico, o la visita está asignada a otro técnico. |
| 404 | La visita no existe. |
| 409 | La visita no está confirmada, o todavía no comienza («La visita aún no comienza»). |

**Ejemplo: visita realizada**

```http
PATCH /api/visitas/c3b89f3c-ff01-4d2a-b19d-7801f8a68527/realizar
Content-Type: application/json

{"nota": "Se cambió el conector de la roseta y se midió la señal: queda estable."}
```

```http
HTTP 200
{
  "visita": {
    "id": "c3b89f3c-ff01-4d2a-b19d-7801f8a68527",
    "codigo": "VT-00013",
    "tipo": "soporte",
    "motivo": "Sin señal en el segundo piso",
    "estado": "realizada",
    "fecha": "2026-12-02",
    "horaInicio": "07:00",
    "horaFin": "08:00",
    "notaTecnico": "Se cambió el conector de la roseta y se midió la señal: queda estable.",
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "direccion": "Av. Angelmó 1520",
    "comuna": "Puerto Montt",
    "tecnicoId": "6e4c3684-c58e-46a9-910b-f6e75e3417c1",
    "tecnicoNombre": "Marcelo Díaz"
  }
}
```

**Ejemplo: la visita aún no comienza**

```http
PATCH /api/visitas/bafc6eb0-25f9-4c71-8900-e2422a6ca883/realizar
Content-Type: application/json

{"nota": "Se revisó el equipo y quedó funcionando."}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "La visita aún no comienza."}}
```

**Ejemplo: segundo intento sobre la misma visita**

```http
PATCH /api/visitas/c3b89f3c-ff01-4d2a-b19d-7801f8a68527/realizar
Content-Type: application/json

{"nota": "Segundo intento sobre la misma visita."}
```

```http
HTTP 409
{
  "error": {
    "codigo": "CONFLICTO",
    "mensaje": "Solo se puede registrar como realizada una visita confirmada."
  }
}
```

### PATCH /visitas/:id/cancelar

**Rol:** Cliente y administrador · **Historia:** M-02

El cliente cancela su visita antes de que comience; el administrador puede cancelar cualquier visita vigente.

**Entrada**

Sin cuerpo (se envía `{}`).

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Visita `cancelada`; queda registrado quién la canceló y cuándo. La franja vuelve a estar disponible. |
| 404 | La visita no existe o es de otro cliente. |
| 409 | La visita ya está realizada o cancelada, o (en el cliente) ya comenzó. |

**Ejemplo: visita cancelada por el cliente**

```http
PATCH /api/visitas/6dad00ba-0a0e-4859-871f-d11a7cf1de97/cancelar
Content-Type: application/json

{}
```

```http
HTTP 200
{
  "visita": {
    "id": "6dad00ba-0a0e-4859-871f-d11a7cf1de97",
    "codigo": "VT-00015",
    "tipo": "soporte",
    "motivo": "Prueba de cancelación del cliente",
    "estado": "cancelada",
    "fecha": "2026-12-07",
    "horaInicio": "09:00",
    "horaFin": "10:00",
    "notaTecnico": null,
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "direccion": "Av. Angelmó 1520",
    "comuna": "Puerto Montt",
    "tecnicoId": null,
    "tecnicoNombre": null
  }
}
```

**Ejemplo: segundo intento**

```http
PATCH /api/visitas/6dad00ba-0a0e-4859-871f-d11a7cf1de97/cancelar
Content-Type: application/json

{}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "La visita ya no se puede cancelar."}}
```

### 6.5 Portal del cliente

### GET /portal/inicio

**Rol:** Cliente · **Historia:** HU-12, HU-13

Plan, estado del servicio, boleta pendiente con alerta y próxima visita.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Plan, estado del servicio, boleta pendiente y próxima visita. `boletaPendiente` es `null` si no hay deuda. `alerta` es verdadera cuando faltan 5 días o menos para el vencimiento; `vencida`, cuando ya pasó; `bloqueada`, cuando la boleta llegó al tercer rechazo y el cliente debe contactar a CONEXSUR; `pagoEstado` es el estado del pago vigente de la boleta (`en_revision`, `por_rendir` o `aprobado`) y es `null` si no tiene ninguno; `diasRestantes` cuenta los días hasta el vencimiento en la zona `America/Santiago` y es negativo si ya venció. |
| 403 | La cuenta no está asociada a un cliente. |

**Ejemplo**

```http
GET /api/portal/inicio
```

```http
HTTP 200
{
  "cliente": {
    "id": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "nombre": "Camila Rojas",
    "estadoServicio": "activo",
    "direccion": "Av. Angelmó 1520",
    "comuna": "Puerto Montt",
    "planNombre": "Fibra 600",
    "planVelocidadMbps": 600,
    "planPrecioClp": 19990
  },
  "boletaPendiente": {
    "id": "373fd4bb-f0a8-47ea-a617-c24552da32ab",
    "codigo": "CNX-000001",
    "periodo": "2026-12-01",
    "montoClp": 19990,
    "vencimiento": "2026-12-06",
    "estado": "pendiente",
    "diasRestantes": 4,
    "pagoEstado": null,
    "bloqueada": false,
    "alerta": true,
    "vencida": false
  },
  "proximaVisita": {
    "codigo": "VT-00014",
    "tipo": "soporte",
    "estado": "confirmada",
    "fecha": "2026-12-03",
    "hora": "10:00"
  }
}
```

### GET /portal/boletas

**Rol:** Cliente · **Historia:** HU-13

Últimas 12 boletas con su código, estado y estado del pago.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Hasta 12 boletas, de la más reciente a la más antigua, con su estado y el estado de su pago. |

**Ejemplo**

```http
GET /api/portal/boletas
```

```http
HTTP 200
{
  "cliente": {"planNombre": "Fibra 600", "planVelocidadMbps": 600},
  "boletas": [
    {
      "id": "373fd4bb-f0a8-47ea-a617-c24552da32ab",
      "codigo": "CNX-000001",
      "periodo": "2026-12-01",
      "montoClp": 19990,
      "vencimiento": "2026-12-06",
      "estado": "pendiente",
      "diasRestantes": 4,
      "pagoEstado": null,
      "bloqueada": false,
      "vencida": false,
      "alerta": true
    }
  ]
}
```

### 6.6 Resumen del administrador

### GET /resumen

**Rol:** Administrador · **Historia:** HU-20 (parcial)

Indicadores del día y pagos por validar para el panel.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Indicadores y próximas visitas. `montoPorCobrar` suma las boletas no pagadas (pendientes y vencidas); `pagosPorValidar` cuenta los pagos en revisión o por rendir; `visitasHoy`, las solicitadas y confirmadas del día; `pedidosNuevos`, los pedidos en estado solicitado, y `pedidosEnCurso`, los confirmados y despachados. |
| 403 | El rol no es administrador. |

**Ejemplo**

```http
GET /api/resumen
```

```http
HTTP 200
{
  "indicadores": {
    "clientesActivos": 8,
    "clientesCortados": 1,
    "solicitudesPendientes": 3,
    "visitasHoy": 2,
    "boletasPendientes": 8,
    "montoPorCobrar": 157920,
    "pagosPorValidar": 0,
    "pedidosNuevos": 1,
    "pedidosEnCurso": 2
  },
  "proximasVisitas": [
    {
      "id": "4ee5f16c-ea75-4684-aa93-8d77267e641e",
      "codigo": "VT-00006",
      "tipo": "soporte",
      "estado": "solicitada",
      "clienteNombre": "Daniela Fuentes Paz",
      "comuna": "Temuco",
      "fecha": "2026-12-02",
      "horaInicio": "12:00",
      "tecnicoNombre": null
    }
  ]
}
```

### 6.7 Boletas

### POST /boletas/generar

**Rol:** Administrador · **Historia:** H2

Genera las boletas de un mes (una por cliente activo con plan, vence el día 10); es idempotente y llega hasta el mes siguiente.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `periodo` | texto | `AAAA-MM`. No puede ser posterior al mes siguiente. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Devuelve cuántas boletas se crearon y cuántas ya existían. Es idempotente: repetir la llamada responde 201 con `creadas: 0`. Los clientes con el servicio cortado o sin plan no se facturan. |
| 400 | Formato inválido o periodo más allá del mes siguiente. |

**Ejemplo: primera llamada**

```http
POST /api/boletas/generar
Content-Type: application/json

{"periodo": "2026-12"}
```

```http
HTTP 201
{"periodo": "2026-12", "creadas": 1, "yaExistian": 7, "clientesSinPlan": 0}
```

**Ejemplo: segunda llamada, mismo periodo**

```http
POST /api/boletas/generar
Content-Type: application/json

{"periodo": "2026-12"}
```

```http
HTTP 201
{"periodo": "2026-12", "creadas": 0, "yaExistian": 8, "clientesSinPlan": 0}
```

### GET /boletas

**Rol:** Administrador y técnico · **Historia:** HU-15

Boletas de un cliente, para registrar un cobro en efectivo.

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `clienteId` | UUID | Obligatorio. |
| `estado` | texto | Opcional: `pendiente`, `vencida` o `pagada`. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Hasta 24 boletas del cliente, de la más reciente a la más antigua. |
| 400 | Falta `clienteId` o no es un UUID. |

**Ejemplo**

```http
GET /api/boletas?clienteId=9be5bf7c-cc8f-4fd1-9724-5ce5a7252a0b
```

```http
HTTP 200
{
  "boletas": [
    {
      "id": "5cf21008-f3f9-4d4f-8587-40621049a775",
      "codigo": "CNX-000017",
      "periodo": "2026-12-01",
      "montoClp": 15990,
      "vencimiento": "2026-12-14",
      "estado": "pendiente"
    }
  ]
}
```

### 6.8 Pagos

El modelo de pagos manuales (transferencia con comprobante y efectivo con recibo), sus estados y sus controles contra el fraude están en [PAGOS.md](PAGOS.md).

### GET /pagos/instrucciones

**Rol:** Cliente · **Historia:** HU-14

Datos de la cuenta que recibe las transferencias y glosa sugerida.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Datos de la cuenta que recibe las transferencias (variables `TRANSFERENCIA_*`) y las reglas que el cliente debe seguir. |

**Ejemplo**

```http
GET /api/pagos/instrucciones
```

```http
HTTP 200
{
  "cuenta": {
    "banco": "Banco de ejemplo",
    "tipoCuenta": "Cuenta corriente",
    "numero": "00000000",
    "titular": "CONEXSUR SpA",
    "rut": "00.000.000-0",
    "correo": "pagos@conexsur.example"
  },
  "reglas": ["Transfiere el monto exacto de la boleta (o la suma de las boletas que pagas)."]
}
```

### GET /pagos/mios

**Rol:** Cliente · **Historia:** HU-14

Pagos del cliente con su estado y motivo de rechazo.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pagos del cliente, con las boletas que cubre y el motivo si se rechazó. No incluye quién los revisó. |

**Ejemplo**

```http
GET /api/pagos/mios
```

```http
HTTP 200
{
  "pagos": [
    {
      "id": "e11b455f-a5eb-40c2-a7e6-4c0f5212df96",
      "codigo": "PG-00001",
      "metodo": "transferencia",
      "estado": "en_revision",
      "montoClp": 19990,
      "fechaPago": "2026-12-02",
      "nroOperacion": "AB123456",
      "bancoOrigen": "Banco Estado",
      "folioRecibo": null,
      "tieneComprobante": true,
      "motivo": null,
      "revisadoEn": null,
      "creadoEn": "2026-12-02T13:37:04.415Z",
      "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
      "clienteNombre": "Camila Rojas",
      "boletas": [
        {
          "id": "373fd4bb-f0a8-47ea-a617-c24552da32ab",
          "codigo": "CNX-000001",
          "periodo": "2026-12-01",
          "montoClp": 19990
        }
      ]
    }
  ]
}
```

### POST /pagos/comprobantes

**Rol:** Autenticado · **Historia:** HU-14

Sube el comprobante (JPG, PNG o PDF, máximo 5 MB); valida tipo y firma del archivo y guarda su hash SHA-256. 30 subidas por IP cada 15 minutos.

**Entrada**

El cuerpo es el archivo en binario y la cabecera `Content-Type` debe ser `image/jpeg`, `image/png` o `application/pdf`. Máximo 5 MB. El servidor comprueba que los primeros bytes del archivo correspondan al tipo declarado y guarda su hash SHA-256.

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Comprobante guardado; devuelve su `id` para usarlo en el pago. |
| 413 | Más de 5 MB. |
| 415 | Tipo no permitido o contenido que no corresponde al tipo declarado. |
| 429 | Más de 30 subidas por IP en 15 minutos. |

**Ejemplo: comprobante guardado**

```http
POST /api/pagos/comprobantes
Content-Type: image/png

(cuerpo: el archivo en binario)
```

```http
HTTP 201
{
  "comprobante": {"id": "36cb4870-fca8-4cdd-a74e-aeda70228579", "tipo": "image/png", "tamanoBytes": 136}
}
```

**Ejemplo: tipo no permitido**

```http
POST /api/pagos/comprobantes
Content-Type: text/plain

(cuerpo: el archivo en binario)
```

```http
HTTP 415
{
  "error": {"codigo": "TIPO_NO_PERMITIDO", "mensaje": "Sube una imagen JPG, PNG o un PDF de hasta 5 MB."}
}
```

**Ejemplo: contenido que no es un PNG**

```http
POST /api/pagos/comprobantes
Content-Type: image/png

(cuerpo: el archivo en binario)
```

```http
HTTP 415
{
  "error": {"codigo": "TIPO_NO_PERMITIDO", "mensaje": "El archivo no corresponde al tipo indicado."}
}
```

### POST /pagos/transferencia

**Rol:** Cliente · **Historia:** HU-14

Reporta una transferencia por una o varias boletas con comprobante, banco, N.º de operación y fecha. Queda En revisión.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `boletaIds` | lista de UUID | 1 a 12 boletas del cliente, sin repetir. |
| `montoClp` | entero | Debe ser exactamente la suma de las boletas (máximo 10.000.000). |
| `nroOperacion` | texto | 4 a 30 caracteres: letras, números y guiones. Se guarda en mayúsculas. |
| `bancoOrigen` | texto | 2 a 40 caracteres. |
| `fechaPago` | texto | `AAAA-MM-DD`; no futura ni de hace más de 60 días. |
| `comprobanteId` | UUID | Comprobante subido antes por el mismo usuario y no usado en otro pago. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Pago creado en estado `en_revision`; las boletas siguen pendientes hasta que el administrador lo apruebe. |
| 400 | Campo inválido, monto distinto al de las boletas o fecha fuera de rango. |
| 404 | Una boleta no existe o no es del cliente, o el comprobante no existe o lo subió otra persona. |
| 409 | Una boleta ya está pagada o ya tiene un pago en revisión o aprobado; la boleta llegó al máximo de 3 rechazos; el comprobante o el número de operación ya se usaron. |

**Ejemplo: pago reportado**

```http
POST /api/pagos/transferencia
Content-Type: application/json

{
  "boletaIds": ["373fd4bb-f0a8-47ea-a617-c24552da32ab"],
  "montoClp": 19990,
  "nroOperacion": "ab123456",
  "bancoOrigen": "Banco Estado",
  "fechaPago": "2026-12-02",
  "comprobanteId": "36cb4870-fca8-4cdd-a74e-aeda70228579"
}
```

```http
HTTP 201
{
  "pago": {
    "id": "e11b455f-a5eb-40c2-a7e6-4c0f5212df96",
    "codigo": "PG-00001",
    "metodo": "transferencia",
    "estado": "en_revision",
    "montoClp": 19990,
    "fechaPago": "2026-12-02",
    "nroOperacion": "AB123456",
    "bancoOrigen": "Banco Estado",
    "folioRecibo": null,
    "tieneComprobante": true,
    "motivo": null,
    "revisadoEn": null,
    "creadoEn": "2026-12-02T13:37:04.415Z",
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "clienteRut": "12456789-0",
    "registradoPor": "Camila Rojas",
    "revisadoPor": null,
    "boletas": [
      {
        "id": "373fd4bb-f0a8-47ea-a617-c24552da32ab",
        "codigo": "CNX-000001",
        "periodo": "2026-12-01",
        "montoClp": 19990
      }
    ]
  }
}
```

**Ejemplo: monto incorrecto**

```http
POST /api/pagos/transferencia
Content-Type: application/json

{
  "boletaIds": ["373fd4bb-f0a8-47ea-a617-c24552da32ab"],
  "montoClp": 18990,
  "nroOperacion": "ab123456",
  "bancoOrigen": "Banco Estado",
  "fechaPago": "2026-12-02",
  "comprobanteId": "36cb4870-fca8-4cdd-a74e-aeda70228579"
}
```

```http
HTTP 400
{"error": {"codigo": "VALIDACION", "mensaje": "El monto debe ser exactamente $19.990."}}
```

**Ejemplo: comprobante ya usado**

```http
POST /api/pagos/transferencia
Content-Type: application/json

{
  "boletaIds": ["373fd4bb-f0a8-47ea-a617-c24552da32ab"],
  "montoClp": 19990,
  "nroOperacion": "ZZ998877",
  "bancoOrigen": "Banco Estado",
  "fechaPago": "2026-12-02",
  "comprobanteId": "36cb4870-fca8-4cdd-a74e-aeda70228579"
}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "Ese comprobante ya se usó en otro pago."}}
```

### POST /pagos/efectivo

**Rol:** Administrador y técnico · **Historia:** HU-15

Registra un cobro en efectivo con folio del recibo. El técnico lo deja Por rendir; el administrador, Aprobado.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `clienteId` | UUID | Cliente que paga. |
| `boletaIds` | lista de UUID | 1 a 12 boletas del cliente, sin repetir. |
| `montoClp` | entero | Exactamente la suma de las boletas. |
| `folioRecibo` | texto | 1 a 20 caracteres: letras, números y guiones. Se guarda en mayúsculas; no se puede repetir. |
| `fechaPago` | texto | Opcional, `AAAA-MM-DD`; por defecto hoy. |
| `comprobanteId` | UUID | Opcional: foto del recibo. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Pago creado. Si lo registra el administrador queda `aprobado` y las boletas `pagadas`; si lo registra un técnico queda `por_rendir` hasta que el administrador confirme que recibió el dinero. |
| 400 | Campo inválido o monto distinto al de las boletas. |
| 403 | El rol es cliente. |
| 404 | El cliente o una boleta no existe. |
| 409 | Boleta ya pagada o con pago vigente, o folio ya utilizado. |

**Ejemplo: cobro registrado por un técnico**

```http
POST /api/pagos/efectivo
Content-Type: application/json

{
  "clienteId": "9be5bf7c-cc8f-4fd1-9724-5ce5a7252a0b",
  "boletaIds": ["5cf21008-f3f9-4d4f-8587-40621049a775"],
  "montoClp": 15990,
  "folioRecibo": "r-0001",
  "fechaPago": "2026-12-02"
}
```

```http
HTTP 201
{
  "pago": {
    "id": "100b4147-1f28-4771-908c-0ee5391a9a60",
    "codigo": "PG-00003",
    "metodo": "efectivo",
    "estado": "por_rendir",
    "montoClp": 15990,
    "motivo": null,
    "revisadoEn": null,
    "revisadoPor": null
  }
}
```

**Ejemplo: cobro registrado por el administrador**

```http
POST /api/pagos/efectivo
Content-Type: application/json

{
  "clienteId": "78127b0d-15d5-42cb-8933-07b2f035439e",
  "boletaIds": ["b5fe4d1f-c097-4864-87f4-36c9578c4248"],
  "montoClp": 19990,
  "folioRecibo": "R-0002"
}
```

```http
HTTP 201
{
  "pago": {
    "id": "571fade4-0f12-492b-826d-401bdf58b51f",
    "codigo": "PG-00004",
    "metodo": "efectivo",
    "estado": "aprobado",
    "montoClp": 19990,
    "motivo": null,
    "revisadoEn": "2026-12-02T13:37:04.511Z",
    "revisadoPor": "Andrea Contreras"
  }
}
```

### GET /pagos

**Rol:** Administrador · **Historia:** HU-15

Lista los pagos con filtro por estado, paginados.

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `estado` | texto | Opcional: `en_revision`, `por_rendir`, `aprobado`, `rechazado`, `anulado` o `fraude`. |
| `metodo` | texto | Opcional: `transferencia` o `efectivo`. |
| `clienteId` | UUID | Opcional. |
| `pagina`, `porPagina` | entero | Ver [Paginación](#4-paginación). |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pagos filtrados y bloque `paginacion`. |
| 400 | Filtro inválido. |

**Ejemplo: `GET /api/pagos?estado=en_revision&pagina=1&porPagina=2` (campos seleccionados)**

```http
GET /api/pagos?estado=en_revision&pagina=1&porPagina=2
```

```http
HTTP 200
{
  "pagos": [
    {
      "id": "e11b455f-a5eb-40c2-a7e6-4c0f5212df96",
      "codigo": "PG-00001",
      "metodo": "transferencia",
      "estado": "en_revision",
      "montoClp": 19990,
      "motivo": null,
      "revisadoEn": null,
      "revisadoPor": null
    }
  ],
  "paginacion": {"pagina": 1, "porPagina": 2, "total": 1, "paginas": 1}
}
```

### GET /pagos/:id

**Rol:** Administrador · **Historia:** HU-15

Detalle del pago con boletas, cliente y quién lo revisó.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pago con sus boletas, el cliente y quién lo registró y lo revisó. |
| 404 | El pago no existe. |

**Ejemplo**

```http
GET /api/pagos/e11b455f-a5eb-40c2-a7e6-4c0f5212df96
```

```http
HTTP 200
{
  "pago": {
    "id": "e11b455f-a5eb-40c2-a7e6-4c0f5212df96",
    "codigo": "PG-00001",
    "metodo": "transferencia",
    "estado": "en_revision",
    "montoClp": 19990,
    "fechaPago": "2026-12-02",
    "nroOperacion": "AB123456",
    "bancoOrigen": "Banco Estado",
    "folioRecibo": null,
    "tieneComprobante": true,
    "motivo": null,
    "revisadoEn": null,
    "creadoEn": "2026-12-02T13:37:04.415Z",
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "clienteRut": "12456789-0",
    "registradoPor": "Camila Rojas",
    "revisadoPor": null,
    "boletas": [
      {
        "id": "373fd4bb-f0a8-47ea-a617-c24552da32ab",
        "codigo": "CNX-000001",
        "periodo": "2026-12-01",
        "montoClp": 19990
      }
    ]
  }
}
```

### GET /pagos/:id/comprobante

**Rol:** Administrador, quien registró el pago y cliente dueño · **Historia:** HU-15

Entrega el archivo del comprobante (sin caché).

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | El archivo, con `Content-Type` del comprobante, `Content-Disposition: inline` y `Cache-Control: private, no-store`. |
| 403 | La sesión no es del administrador, de quien registró el pago ni del cliente dueño. |
| 404 | El pago no tiene comprobante. |

**Ejemplo**

```http
GET /api/pagos/e11b455f-a5eb-40c2-a7e6-4c0f5212df96/comprobante
```

```http
HTTP 200
Content-Type: image/png
Content-Disposition: inline
Cache-Control: private, no-store

(el archivo en binario)
```

### POST /pagos/:id/aprobar

**Rol:** Administrador · **Historia:** HU-15

Aprueba desde En revisión o Por rendir: pago Aprobado y boletas Pagadas en una transacción.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pago `aprobado` y boletas `pagadas`, en una sola transacción. `sugerirReactivar` es verdadero si el cliente estaba cortado y ya no debe nada: el administrador decide si reactivar el servicio. |
| 404 | El pago no existe. |
| 409 | El pago no está en revisión ni por rendir. Si dos administradores aprueban a la vez, solo una solicitud tiene éxito. |

**Ejemplo (campos seleccionados)**

```http
POST /api/pagos/a5f236a4-5541-4496-9c50-ffdc6318ecf7/aprobar
Content-Type: application/json

{}
```

```http
HTTP 200
{
  "pago": {
    "id": "a5f236a4-5541-4496-9c50-ffdc6318ecf7",
    "codigo": "PG-00002",
    "metodo": "transferencia",
    "estado": "aprobado",
    "montoClp": 19990,
    "motivo": null,
    "revisadoEn": "2026-12-02T13:37:04.475Z",
    "revisadoPor": "Andrea Contreras"
  },
  "sugerirReactivar": false
}
```

### POST /pagos/:id/rechazar

**Rol:** Administrador · **Historia:** HU-15

Rechaza con motivo obligatorio; la boleta sigue por cobrar (máximo 3 rechazos por boleta).

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `motivo` | texto | Obligatorio, 5 a 300 caracteres. El cliente lo ve en su portal. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pago `rechazado`. La boleta sigue por cobrar y el cliente puede reintentar, hasta el tercer rechazo de la misma boleta. |
| 400 | Falta el motivo. |
| 409 | El pago no está en revisión ni por rendir. |

**Ejemplo (campos seleccionados)**

```http
POST /api/pagos/e11b455f-a5eb-40c2-a7e6-4c0f5212df96/rechazar
Content-Type: application/json

{"motivo": "El monto del comprobante no coincide con la cartola"}
```

```http
HTTP 200
{
  "pago": {
    "id": "e11b455f-a5eb-40c2-a7e6-4c0f5212df96",
    "codigo": "PG-00001",
    "metodo": "transferencia",
    "estado": "rechazado",
    "montoClp": 19990,
    "motivo": "El monto del comprobante no coincide con la cartola",
    "revisadoEn": "2026-12-02T13:37:04.449Z",
    "revisadoPor": "Andrea Contreras"
  }
}
```

**Ejemplo: sin motivo**

```http
POST /api/pagos/e11b455f-a5eb-40c2-a7e6-4c0f5212df96/rechazar
Content-Type: application/json

{}
```

```http
HTTP 400
{
  "error": {
    "codigo": "VALIDACION",
    "mensaje": "Datos inválidos.",
    "detalle": [{"campo": "motivo", "mensaje": "Invalid input: expected string, received undefined"}]
  }
}
```

**Ejemplo: acción sobre un pago ya rechazado**

```http
POST /api/pagos/e11b455f-a5eb-40c2-a7e6-4c0f5212df96/aprobar
Content-Type: application/json

{}
```

```http
HTTP 409
{
  "error": {"codigo": "CONFLICTO", "mensaje": "El pago está «rechazado» y no admite esta acción."}
}
```

### POST /pagos/:id/anular

**Rol:** Administrador · **Historia:** HU-15

Anula un pago aprobado con motivo; la boleta vuelve a por cobrar.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `motivo` | texto | Obligatorio, 5 a 300 caracteres. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pago `anulado`; sus boletas vuelven a por cobrar. |
| 400 | Falta el motivo. |
| 409 | Solo se anula un pago `aprobado`. |

**Ejemplo (campos seleccionados)**

```http
POST /api/pagos/571fade4-0f12-492b-826d-401bdf58b51f/anular
Content-Type: application/json

{"motivo": "El recibo se emitió por un monto equivocado"}
```

```http
HTTP 200
{
  "pago": {
    "id": "571fade4-0f12-492b-826d-401bdf58b51f",
    "codigo": "PG-00004",
    "metodo": "efectivo",
    "estado": "anulado",
    "montoClp": 19990,
    "motivo": "El recibo se emitió por un monto equivocado",
    "revisadoEn": "2026-12-02T13:37:04.519Z",
    "revisadoPor": "Andrea Contreras"
  }
}
```

### POST /pagos/:id/fraude

**Rol:** Administrador · **Historia:** HU-15

Marca una transferencia como fraude con motivo: corta el servicio del cliente y recomienda enviar un técnico.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `motivo` | texto | Obligatorio, 5 a 300 caracteres. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pago en estado `fraude`; si estaba aprobado, sus boletas vuelven a por cobrar. El servicio del cliente pasa a `cortado` (con auditoría) y la respuesta recomienda enviar un técnico al domicilio. |
| 400 | Falta el motivo. |
| 409 | Solo se marca como fraude una transferencia en revisión o aprobada. |

**Ejemplo (campos seleccionados)**

```http
POST /api/pagos/519113f4-83fc-4ffa-9fab-4dd314cdd024/fraude
Content-Type: application/json

{"motivo": "El comprobante no aparece en la cartola del banco"}
```

```http
HTTP 200
{
  "pago": {
    "id": "519113f4-83fc-4ffa-9fab-4dd314cdd024",
    "codigo": "PG-00005",
    "metodo": "transferencia",
    "estado": "fraude",
    "montoClp": 19990,
    "motivo": "El comprobante no aparece en la cartola del banco",
    "revisadoEn": "2026-12-02T13:37:04.549Z",
    "revisadoPor": "Andrea Contreras"
  },
  "servicioCortado": true,
  "visitaTecnicaRecomendada": true
}
```

### 6.9 Catálogo de productos

Mejora M-03. El catálogo reúne planes, servicios y equipos con su precio y, si corresponde, una promoción. No es una tienda en línea: no hay carrito ni pago.

### GET /productos

**Rol:** Cliente y administrador · **Historia:** M-03

Catálogo de planes, servicios y equipos. El cliente ve solo los activos; el administrador, todos.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Productos con `precioClp`, `precioPromocionClp`, `promocionTexto` y `precioFinalClp` (el de promoción si existe). Los servicios van primero. El cliente recibe solo los activos; el administrador, todos. |
| 403 | El rol es técnico. |

**Ejemplo: catálogo del cliente**

```http
GET /api/productos
```

```http
HTTP 200
{
  "productos": [
    {
      "id": "f5a61bf4-c82b-41ff-8519-0ebda6574e5b",
      "nombre": "Cambio a Fibra 600",
      "descripcion": "Sube tu plan a 600 Mbps. CONEXSUR coordina el cambio contigo.",
      "tipo": "servicio",
      "precioClp": 19990,
      "precioPromocionClp": 17990,
      "promocionTexto": "Promoción de diciembre",
      "precioFinalClp": 17990,
      "activo": true
    },
    {
      "id": "3b47975d-841f-47ab-a34d-58e2e8c94c99",
      "nombre": "Cambio a Fibra 940",
      "descripcion": "Sube tu plan a 940 Mbps. CONEXSUR coordina el cambio contigo.",
      "tipo": "servicio",
      "precioClp": 24990,
      "precioPromocionClp": null,
      "promocionTexto": null,
      "precioFinalClp": 24990,
      "activo": true
    }
  ]
}
```

**Ejemplo: el técnico no tiene acceso**

```http
GET /api/productos
```

```http
HTTP 403
{"error": {"codigo": "PROHIBIDO", "mensaje": "No tienes permisos para esta acción."}}
```

### POST /productos

**Rol:** Administrador · **Historia:** M-03

Crea un producto, con promoción opcional (precio menor y texto).

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `nombre` | texto | 3 a 80 caracteres; no se repite. |
| `descripcion` | texto | 5 a 300 caracteres. |
| `tipo` | texto | `servicio` o `equipo`. |
| `precioClp` | entero | Mayor que 0, hasta 10.000.000. |
| `precioPromocionClp` | entero | Opcional; menor que `precioClp`. Va junto con `promocionTexto`. |
| `promocionTexto` | texto | Opcional, 3 a 60 caracteres. |
| `activo` | booleano | Opcional; por defecto verdadero. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Producto creado. |
| 400 | Campo inválido, o promoción incoherente (con `detalle`). |
| 403 | El rol no es administrador. |
| 409 | Ya existe un producto con ese nombre. |

**Ejemplo: producto creado**

```http
POST /api/productos
Content-Type: application/json

{
  "nombre": "Switch de 8 puertos",
  "descripcion": "Switch Gigabit para repartir la red por la casa.",
  "tipo": "equipo",
  "precioClp": 18990
}
```

```http
HTTP 201
{
  "producto": {
    "id": "8ce56110-c7ea-402f-aa3b-70f5d1033779",
    "nombre": "Switch de 8 puertos",
    "descripcion": "Switch Gigabit para repartir la red por la casa.",
    "tipo": "equipo",
    "precioClp": 18990,
    "precioPromocionClp": null,
    "promocionTexto": null,
    "precioFinalClp": 18990,
    "activo": true
  }
}
```

**Ejemplo: promoción más cara que el precio normal**

```http
POST /api/productos
Content-Type: application/json

{
  "nombre": "Switch de 8 puertos",
  "descripcion": "Switch Gigabit para repartir la red por la casa.",
  "tipo": "equipo",
  "precioClp": 18990,
  "precioPromocionClp": 20990,
  "promocionTexto": "Pack hogar"
}
```

```http
HTTP 400
{
  "error": {
    "codigo": "VALIDACION",
    "mensaje": "Datos inválidos.",
    "detalle": [
      {
        "campo": "precioPromocionClp",
        "mensaje": "La promoción necesita un precio menor que el normal y un texto que la describa."
      }
    ]
  }
}
```

**Ejemplo: nombre repetido**

```http
POST /api/productos
Content-Type: application/json

{
  "nombre": "Switch de 8 puertos",
  "descripcion": "Otro producto con el mismo nombre.",
  "tipo": "equipo",
  "precioClp": 19990
}
```

```http
HTTP 409
{"error": {"codigo": "CONFLICTO", "mensaje": "Ya existe un producto con ese nombre."}}
```

### PATCH /productos/:id

**Rol:** Administrador · **Historia:** M-03

Edita un producto: precio, promoción o visibilidad.

**Entrada**

Cualquiera de los campos de `POST /productos`, al menos uno. Enviar `precioPromocionClp: null` y `promocionTexto: null` quita la promoción. Desactivar un producto (`activo: false`) lo oculta del cliente; los pedidos anteriores lo conservan.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Producto actualizado. |
| 400 | Campo inválido o promoción incoherente. |
| 404 | El producto no existe. |
| 409 | El nombre ya existe. |

**Ejemplo: agregar una promoción**

```http
PATCH /api/productos/8ce56110-c7ea-402f-aa3b-70f5d1033779
Content-Type: application/json

{"precioPromocionClp": 15990, "promocionTexto": "Pack hogar"}
```

```http
HTTP 200
{
  "producto": {
    "id": "8ce56110-c7ea-402f-aa3b-70f5d1033779",
    "nombre": "Switch de 8 puertos",
    "descripcion": "Switch Gigabit para repartir la red por la casa.",
    "tipo": "equipo",
    "precioClp": 18990,
    "precioPromocionClp": 15990,
    "promocionTexto": "Pack hogar",
    "precioFinalClp": 15990,
    "activo": true
  }
}
```

### 6.10 Pedidos

Mejora M-04. El cliente pide productos o servicios del catálogo y el administrador los gestiona: confirma, despacha y entrega. No hay pago en línea; el cobro se coordina con CONEXSUR. Estados y transiciones:

```text
solicitado -> confirmado | cancelado
confirmado -> despachado | cancelado
despachado -> entregado
entregado y cancelado son finales
```

El servidor calcula el total con el precio vigente (promoción incluida) y guarda en cada ítem una copia del nombre y del precio, de modo que editar el catálogo después no cambia un pedido ya hecho. Un cliente puede tener hasta 5 pedidos en estado `solicitado` a la vez.

### POST /pedidos

**Rol:** Cliente · **Historia:** M-04

Pide uno o varios productos (hasta 10, de 1 a 5 unidades). Máximo 5 pedidos solicitados a la vez.

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `items` | lista | 1 a 10 elementos con `productoId` (UUID) y `cantidad` (1 a 5); sin productos repetidos. |
| `comentario` | texto | Opcional, hasta 300 caracteres. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 201 | Pedido creado en estado `solicitado`, con su código `PD-` y sus ítems. |
| 400 | Lista vacía, cantidad fuera de rango o productos repetidos. |
| 403 | La cuenta no está asociada a un cliente. |
| 409 | Un producto no existe o no está activo, o el cliente ya tiene 5 pedidos solicitados. |

**Ejemplo: pedido creado**

```http
POST /api/pedidos
Content-Type: application/json

{
  "items": [
    {"productoId": "7acca9e9-029f-4b9d-95f3-ada588da2b03", "cantidad": 1},
    {"productoId": "f5a61bf4-c82b-41ff-8519-0ebda6574e5b", "cantidad": 1}
  ],
  "comentario": "Prefiero que lo traigan en la tarde."
}
```

```http
HTTP 201
{
  "pedido": {
    "id": "2c9cd40d-4b2b-496f-b0b7-6517c1639a36",
    "codigo": "PD-00005",
    "estado": "solicitado",
    "totalClp": 52980,
    "direccionEntrega": "Av. Angelmó 1520, Puerto Montt",
    "comentario": "Prefiero que lo traigan en la tarde.",
    "notaAdmin": null,
    "creadoEn": "2026-12-02T13:37:04.708Z",
    "confirmadoEn": null,
    "despachadoEn": null,
    "entregadoEn": null,
    "canceladoEn": null,
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "clienteTelefono": "+56 9 9903 3173",
    "items": [
      {
        "productoId": "f5a61bf4-c82b-41ff-8519-0ebda6574e5b",
        "nombre": "Cambio a Fibra 600",
        "cantidad": 1,
        "precioUnitarioClp": 17990
      }
    ]
  }
}
```

**Ejemplo: cantidad fuera de rango**

```http
POST /api/pedidos
Content-Type: application/json

{"items": [{"productoId": "7acca9e9-029f-4b9d-95f3-ada588da2b03", "cantidad": 9}]}
```

```http
HTTP 400
{
  "error": {
    "codigo": "VALIDACION",
    "mensaje": "Datos inválidos.",
    "detalle": [{"campo": "items.0.cantidad", "mensaje": "Máximo 5 unidades por producto."}]
  }
}
```

### GET /pedidos/mios

**Rol:** Cliente · **Historia:** M-04

Pedidos del cliente con su estado, sus productos y el mensaje de CONEXSUR.

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pedidos del cliente, del más reciente al más antiguo. |

**Ejemplo**

```http
GET /api/pedidos/mios
```

```http
HTTP 200
{
  "pedidos": [
    {
      "id": "cd82db46-ccbd-4720-8cb7-4a74f5bcfffa",
      "codigo": "PD-00006",
      "estado": "solicitado",
      "totalClp": 31980,
      "direccionEntrega": "Av. Angelmó 1520, Puerto Montt",
      "comentario": null,
      "notaAdmin": null,
      "creadoEn": "2026-12-02T13:37:04.717Z",
      "confirmadoEn": null,
      "despachadoEn": null,
      "entregadoEn": null,
      "canceladoEn": null,
      "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
      "clienteNombre": "Camila Rojas",
      "clienteTelefono": "+56 9 9903 3173",
      "items": [
        {
          "productoId": "8ce56110-c7ea-402f-aa3b-70f5d1033779",
          "nombre": "Switch de 8 puertos",
          "cantidad": 2,
          "precioUnitarioClp": 15990
        }
      ]
    }
  ]
}
```

### PATCH /pedidos/:id/cancelar

**Rol:** Cliente · **Historia:** M-04

El cliente cancela su pedido mientras esté solicitado.

**Entrada**

Sin cuerpo (se envía `{}`).

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pedido `cancelado`. |
| 404 | El pedido no existe o es de otro cliente. |
| 409 | El pedido ya no está en estado `solicitado`. |

**Ejemplo: pedido cancelado**

```http
PATCH /api/pedidos/cd82db46-ccbd-4720-8cb7-4a74f5bcfffa/cancelar
Content-Type: application/json

{}
```

```http
HTTP 200
{
  "pedido": {
    "id": "cd82db46-ccbd-4720-8cb7-4a74f5bcfffa",
    "codigo": "PD-00006",
    "estado": "cancelado",
    "totalClp": 31980,
    "direccionEntrega": "Av. Angelmó 1520, Puerto Montt",
    "comentario": null,
    "notaAdmin": null,
    "creadoEn": "2026-12-02T13:37:04.717Z",
    "confirmadoEn": null,
    "despachadoEn": null,
    "entregadoEn": null,
    "canceladoEn": "2026-12-02T13:37:04.746Z",
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "clienteTelefono": "+56 9 9903 3173",
    "items": [
      {
        "productoId": "8ce56110-c7ea-402f-aa3b-70f5d1033779",
        "nombre": "Switch de 8 puertos",
        "cantidad": 2,
        "precioUnitarioClp": 15990
      }
    ]
  }
}
```

**Ejemplo: segundo intento**

```http
PATCH /api/pedidos/cd82db46-ccbd-4720-8cb7-4a74f5bcfffa/cancelar
Content-Type: application/json

{}
```

```http
HTTP 409
{
  "error": {
    "codigo": "CONFLICTO",
    "mensaje": "El pedido ya fue atendido. Para cancelarlo, contacta a CONEXSUR."
  }
}
```

### GET /pedidos

**Rol:** Administrador · **Historia:** M-04

Pedidos de todos los clientes, con filtro por estado, paginados.

**Entrada**

| Parámetro (query) | Tipo | Regla |
|---|---|---|
| `estado` | texto | Opcional: `solicitado`, `confirmado`, `despachado`, `entregado` o `cancelado`. |
| `pagina`, `porPagina` | entero | Ver [Paginación](#4-paginación). |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pedidos con datos del cliente y bloque `paginacion`. Del más reciente al más antiguo. |
| 403 | El rol no es administrador. |

**Ejemplo: `GET /api/pedidos?estado=solicitado&pagina=1&porPagina=2` (recortado)**

```http
GET /api/pedidos?estado=solicitado&pagina=1&porPagina=2
```

```http
HTTP 200
{
  "pedidos": [
    {
      "id": "2c9cd40d-4b2b-496f-b0b7-6517c1639a36",
      "codigo": "PD-00005",
      "estado": "solicitado",
      "totalClp": 52980,
      "direccionEntrega": "Av. Angelmó 1520, Puerto Montt",
      "comentario": "Prefiero que lo traigan en la tarde.",
      "notaAdmin": null,
      "creadoEn": "2026-12-02T13:37:04.708Z",
      "confirmadoEn": null,
      "despachadoEn": null,
      "entregadoEn": null,
      "canceladoEn": null,
      "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
      "clienteNombre": "Camila Rojas",
      "clienteTelefono": "+56 9 9903 3173",
      "items": [
        {
          "productoId": "f5a61bf4-c82b-41ff-8519-0ebda6574e5b",
          "nombre": "Cambio a Fibra 600",
          "cantidad": 1,
          "precioUnitarioClp": 17990
        }
      ]
    }
  ],
  "paginacion": {"pagina": 1, "porPagina": 2, "total": 2, "paginas": 1}
}
```

### PATCH /pedidos/:id/estado

**Rol:** Administrador · **Historia:** M-04

Confirma, despacha, entrega o cancela un pedido (la cancelación exige mensaje).

**Entrada**

| Campo | Tipo | Regla |
|---|---|---|
| `estado` | texto | `confirmado`, `despachado`, `entregado` o `cancelado`, según las transiciones permitidas. |
| `nota` | texto | 3 a 300 caracteres. Mensaje para el cliente; obligatorio al cancelar. |

**Respuestas**

| HTTP | Significado |
|---|---|
| 200 | Pedido en el nuevo estado, con la fecha del cambio y quién lo hizo. |
| 400 | Estado inválido o cancelación sin mensaje. |
| 404 | El pedido no existe. |
| 409 | Transición no permitida. |

**Ejemplo: pedido confirmado con mensaje**

```http
PATCH /api/pedidos/2c9cd40d-4b2b-496f-b0b7-6517c1639a36/estado
Content-Type: application/json

{"estado": "confirmado", "nota": "Pedido confirmado. Te llamamos para coordinar la entrega."}
```

```http
HTTP 200
{
  "pedido": {
    "id": "2c9cd40d-4b2b-496f-b0b7-6517c1639a36",
    "codigo": "PD-00005",
    "estado": "confirmado",
    "totalClp": 52980,
    "direccionEntrega": "Av. Angelmó 1520, Puerto Montt",
    "comentario": "Prefiero que lo traigan en la tarde.",
    "notaAdmin": "Pedido confirmado. Te llamamos para coordinar la entrega.",
    "creadoEn": "2026-12-02T13:37:04.708Z",
    "confirmadoEn": "2026-12-02T13:37:04.762Z",
    "despachadoEn": null,
    "entregadoEn": null,
    "canceladoEn": null,
    "clienteId": "4b5d7005-6075-4852-90c4-cd52eb67e9d5",
    "clienteNombre": "Camila Rojas",
    "clienteTelefono": "+56 9 9903 3173",
    "items": [
      {
        "productoId": "f5a61bf4-c82b-41ff-8519-0ebda6574e5b",
        "nombre": "Cambio a Fibra 600",
        "cantidad": 1,
        "precioUnitarioClp": 17990
      }
    ]
  }
}
```

**Ejemplo: salto de estado no permitido**

```http
PATCH /api/pedidos/2c9cd40d-4b2b-496f-b0b7-6517c1639a36/estado
Content-Type: application/json

{"estado": "entregado"}
```

```http
HTTP 409
{
  "error": {
    "codigo": "CONFLICTO",
    "mensaje": "No se puede pasar el pedido de «solicitado» a «entregado»."
  }
}
```

## Cómo reproducir los ejemplos

Los ejemplos no se escribieron a mano: los genera el script `docs/verificacion/capturar_api.py`, que recorre un flujo completo contra la API real y guarda cada petición y respuesta en `docs/verificacion/ejemplos_api.json`.

```sh
cd server
npm run semilla -- --limpiar     # deja la base de desarrollo con los datos de demostración (borra lo que haya)
npm run dev                      # API en http://localhost:3000
# en otra terminal, desde la raíz del repositorio:
pip install pillow
python3 docs/verificacion/capturar_api.py
```

Los identificadores (UUID) y las marcas de tiempo cambian en cada ejecución; la estructura y los códigos de respuesta no. El script no corre contra una base con datos reales: la semilla con `--limpiar` borra todas las tablas de negocio.

## Documentos relacionados

- [ARQUITECTURA.md](ARQUITECTURA.md): capas, seguridad y decisiones de diseño.
- [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md): tablas, restricciones e índices que respaldan estas reglas.
- [PAGOS.md](PAGOS.md): estados, transiciones y controles del módulo de pagos.
- [PRUEBAS.md](PRUEBAS.md): las 93 pruebas automáticas y la trazabilidad con las historias.
