# Integración con Mercado Pago (Ciclo 2: HU-14 y HU-15)

Investigación del 18 de octubre de 2026. Explica cómo integrar Checkout Pro en CONEXSUR, qué se verificó y qué falta confirmar en la primera prueba real. No obliga a cambiar los documentos ya entregados: el flujo de la sección 14.7 de la Arquitectura se mantiene, con los ajustes de la sección 5.

## 1. Recomendación

1. **Checkout Pro con preferencias**, usando el SDK oficial `mercadopago` (versión 3.6.1, requiere Node 18 o superior y no tiene dependencias).
2. **El pago se confirma solo por aviso (webhook) verificado.** El servidor valida la firma, consulta el pago a la API de Mercado Pago con su token y recién entonces actualiza la boleta. Nada de lo que traiga la URL de retorno confirma un pago.
3. **Respaldo por consulta.** Si el aviso se demora, la pantalla de retorno hace que el servidor consulte el pago por `external_reference` y aplique la misma regla de confirmación.

**Preferencias u Orders.** Mercado Pago tiene dos caminos para Checkout Pro. El de preferencias es el que ya diseñamos: preferencia, `init_point`, aviso `payment`, consulta del pago. El nuevo usa la API Orders (`POST /v1/orders`, responde un `checkout_url` y envía avisos del tipo `order`); la página de visión general lo lista como disponible en Chile y el README del SDK ya lo usa de ejemplo. Elegimos preferencias porque calzan con el esquema y los documentos entregados (`mp_preferencia_id`, sección 14.7), el SDK 3.6.1 las soporta y sus páginas siguen publicadas. En el sitio de Colombia esas páginas llevan un aviso que invita a conocer Orders; no leí ningún aviso de retiro, pero tampoco pude abrir la versión en español de Chile. La pasarela queda aislada en un adaptador: pasar a Orders más adelante cambia ese archivo, el tipo de aviso y la columna del identificador, y nada más.

## 2. Qué preparar en Mercado Pago antes de programar

1. Una cuenta de Mercado Pago de Chile de uno de ustedes (para pruebas sirve una personal) y entrar a Mercado Pago Developers.
2. En *Tus integraciones*, crear una aplicación de Checkout Pro. Los nombres exactos de los menús pueden variar.
3. Copiar el **Access Token de prueba** (*Credenciales > Pruebas*) a `server/.env` como `MP_ACCESS_TOKEN`. Nunca al repositorio.
4. Crear una **cuenta de prueba de comprador** (*Cuentas de prueba*). Con ella se paga en el checkout, en una ventana de incógnito.
5. Abrir un **túnel HTTPS** hacia el puerto 3000, porque Mercado Pago no puede llamar a `localhost`: `cloudflared tunnel --url http://localhost:3000` o `ngrok http 3000`. Son herramientas externas, no de Mercado Pago. La URL cambia cada vez que se reinicia el túnel.
6. En *Webhooks > Configurar notificaciones*, registrar en **modo pruebas** la URL `https://<túnel>/api/pagos/webhook` con el evento **Pagos**. Al guardar, Mercado Pago genera la **clave secreta** de la aplicación: va en `server/.env` como `MP_WEBHOOK_SECRETO`.

El panel permite una URL para modo pruebas y otra para producción. Una URL enviada al crear la preferencia (`notification_url`) tiene prioridad sobre la del panel.

## 3. Flujo propuesto

1. El cliente pulsa **Pagar** en su boleta. El navegador llama a `POST /api/portal/boletas/:id/pagar` sin enviar monto.
2. El servidor comprueba que la boleta es del cliente y no está pagada, y que no existe un pago aprobado. Reutiliza el pago abierto de menos de 24 horas o crea uno en `pagos` (`iniciado`). Crea la preferencia, guarda `mp_preferencia_id` y la URL de pago, y responde `{ urlPago }`.
3. El navegador va a `init_point`. El comprador paga en Mercado Pago.
4. Mercado Pago lo devuelve a `/portal/pagos/<referencia>/resultado`. La referencia va en la ruta, así que no depende de lo que Mercado Pago agregue a la URL. La pantalla ignora `status` y pide el estado a `GET /api/portal/pagos/:referencia`.
5. Mercado Pago llama a `POST /api/pagos/webhook?data.id=<id>&type=payment`. El servidor debe responder 200 o 201 en menos de 22 segundos.
6. El servidor valida la firma, registra el evento, consulta el pago y, en una transacción, actualiza `pagos`, `boletas` y `auditoria`.
7. Si al volver el pago sigue en `iniciado` o `pendiente`, el servidor consulta `Payment.search` por `external_reference` (a lo más una vez cada 10 segundos por pago) y aplica la misma regla.

## 4. Diseño técnico

### 4.1 Adaptador (único archivo que conoce a Mercado Pago)

`server/src/integraciones/mercadopago.js`. Este código se probó sin red contra el SDK 3.6.1 real: las importaciones nombradas funcionan en ESM, la clave de idempotencia sale en la cabecera `X-Idempotency-Key` y la firma se valida con la plantilla descrita en 4.3.

```js
import { MercadoPagoConfig, Preference, Payment, WebhookSignatureValidator, InvalidWebhookSignatureError } from 'mercadopago';
import { env } from '../config/env.js';
import { ErrorApp } from '../utilidades/errores.js';

// Una configuración NUEVA por llamada. El SDK guarda las requestOptions en la configuración
// que recibe; si se comparte una sola, la idempotencyKey de un pago se pega a los siguientes.
function configuracion() {
  if (!env.MP_ACCESS_TOKEN) throw new ErrorApp(503, 'Los pagos en línea no están configurados.', 'PAGOS_NO_CONFIGURADOS');
  // El SDK usa 60 s de espera por defecto; el webhook tiene 22 s para responder.
  return new MercadoPagoConfig({ accessToken: env.MP_ACCESS_TOKEN, options: { timeout: 8000 } });
}

export async function crearPreferencia({ pagoId, referencia, boletaId, titulo, montoClp, urlRetorno, urlAviso }) {
  const r = await new Preference(configuracion()).create({
    body: {
      items: [{ id: boletaId, title: titulo, quantity: 1, unit_price: montoClp, currency_id: 'CLP' }],
      external_reference: referencia,
      back_urls: { success: urlRetorno, pending: urlRetorno, failure: urlRetorno },
      auto_return: 'approved',
      notification_url: urlAviso,
      statement_descriptor: 'CONEXSUR',
    },
    requestOptions: { idempotencyKey: pagoId },   // un reintento no crea otra preferencia
  });
  return { preferenciaId: r.id, urlPago: r.init_point };
}

export const obtenerPago = (id) => new Payment(configuracion()).get({ id, requestOptions: { maxRetries: 1 } });
export const buscarPagos = (referencia) => new Payment(configuracion()).search({ options: { external_reference: referencia } });

export function firmaValida({ firma, idSolicitud, idDato }) {
  try {
    WebhookSignatureValidator.validate({ xSignature: firma, xRequestId: idSolicitud, dataId: idDato, secret: env.MP_WEBHOOK_SECRETO });
    return true;
  } catch (e) {
    if (e instanceof InvalidWebhookSignatureError) return false;   // e.reason dice por qué (para el registro)
    throw e;
  }
}
```

### 4.2 La preferencia

| Campo | Valor | Para qué |
|---|---|---|
| `items[0]` | id de la boleta, título «Internet <plan> <mes>», cantidad 1, `unit_price` entero, `currency_id: 'CLP'` | El monto sale siempre de `boletas.monto_clp`, nunca del navegador. |
| `external_reference` | `pagos.referencia_externa` (UUID) | Une el pago de Mercado Pago con nuestro registro. |
| `back_urls` | `${ORIGEN_CLIENTE}/portal/pagos/<referencia>/resultado` | Dónde vuelve el comprador. |
| `auto_return` | `approved` | Vuelve solo cuando el pago se aprueba. |
| `notification_url` | `${URL_PUBLICA_API}/api/pagos/webhook` | Dónde avisa Mercado Pago. |
| `statement_descriptor` | `CONEXSUR` | Texto que ve el comprador en su cartola. |

Se deja `binary_mode` sin activar para que un pago en revisión quede `pendiente` en lugar de rechazarse. Si en las pruebas aparecen medios de pago diferido que dejan pagos pendientes por días, se pueden excluir con `payment_methods.excluded_payment_types`.

### 4.3 Webhook

- Ruta pública `POST /api/pagos/webhook`, sin sesión. `verificarOrigen` ya la deja pasar (`/pagos/webhook`). Se le agrega un límite de solicitudes por IP.
- Cabecera `x-signature` con la forma `ts=<número>,v1=<hash>`. El hash es **HMAC-SHA256 en hexadecimal**, con la clave secreta, sobre esta plantilla exacta (verificada en el código del SDK):

  `id:<data.id>;request-id:<cabecera x-request-id>;ts:<ts>;`

- `data.id` se toma de la **query** (`req.query['data.id']`), no del cuerpo. El cuerpo no está firmado y no se usa para decidir nada.
- No se exige ventana de tiempo sobre `ts`: un reintento podría llegar 15 minutos después con la firma original y rechazarlo perdería el aviso. No hace falta, porque el contenido del aviso nunca se da por cierto y siempre se consulta el pago a la API; repetir un aviso válido solo provoca otra consulta.
- Respuestas: firma inválida, 401. Aviso procesado o ignorable, 200. Falla la consulta a Mercado Pago, 500 (el evento queda sin procesar).
- Si Mercado Pago no recibe el 200 o 201 en 22 segundos, reintenta cada 15 minutos.
- Solo se actúa sobre `type=payment`. Otros tipos se guardan y se responde 200.

Registro del evento en `eventos_mercadopago`:

```sql
-- aviso con firma válida: si el x-request-id ya existe, devuelve la fila sin tocarla
INSERT INTO eventos_mercadopago (mp_pago_id, tipo, id_solicitud, carga, firma_valida)
VALUES ($1, $2, $3, $4, true)
ON CONFLICT (id_solicitud) DO UPDATE SET id_solicitud = EXCLUDED.id_solicitud
RETURNING id, procesado;
```

Si `procesado` ya es verdadero se responde 200 sin hacer nada. Si es falso (el intento anterior falló) se procesa de nuevo. Los avisos con firma inválida se guardan con `id_solicitud` nulo, para que un intento falso no ocupe el identificador de un aviso legítimo.

### 4.4 Regla de confirmación

Una sola función, usada por el webhook y por el respaldo. Busca el pago propio por `external_reference`, lo bloquea (`SELECT ... FOR UPDATE`) y decide dentro de la transacción:

| Situación | Acción |
|---|---|
| No existe un pago nuestro con esa referencia | Marcar el evento como procesado; responder 200. |
| `live_mode` no corresponde al entorno (producción exige `true`) | Ignorar y auditar. |
| Moneda distinta de CLP o monto distinto de `pagos.monto_clp` | No tocar la boleta; auditar `pago.monto_distinto`. |
| Nuestro pago ya está `aprobado` con el mismo id de Mercado Pago | Sin cambios (idempotencia). |
| Nuestro pago ya está `aprobado` con otro id y Mercado Pago informa `approved` | Auditar `pago.duplicado`; el reembolso lo decide el administrador. |
| `approved` | Pago `aprobado` y `confirmado_en`; boleta `pagada`; auditoría. Todo en la misma transacción. |
| `pending`, `in_process`, `authorized`, `in_mediation` | Pago `pendiente`. |
| `rejected` | Pago `rechazado`. |
| `cancelled` (incluye `expired`) | Pago `cancelado`. |
| `refunded`, `charged_back` | Solo registrar y auditar. Reembolsos y contracargos quedan fuera del Ciclo 2. |

Un pago `aprobado` nunca retrocede por un aviso posterior: los avisos pueden llegar desordenados.

### 4.5 Esquema y variables

No se toca `001_schema.sql`. Migración nueva, `server/db/003_pagos_mercadopago.sql`:

```sql
ALTER TABLE pagos ADD COLUMN mp_url_pago TEXT;                -- init_point, para reutilizar la preferencia
ALTER TABLE pagos ADD COLUMN ultima_consulta_mp TIMESTAMPTZ;  -- limita el respaldo por consulta
```

Variables de entorno:

| Variable | Estado |
|---|---|
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRETO` | Ya existen como opcionales. Pasan a obligatorias cuando `NODE_ENV=production`. Sin ellas, Pagar responde 503 y el botón queda deshabilitado. |
| `URL_PUBLICA_API` | Nueva. URL HTTPS pública de la API: el túnel en desarrollo, el dominio en producción. |
| `ORIGEN_CLIENTE` | Ya existe. Se usa para las `back_urls`. |

Los tokens de prueba y de producción se parecen (ambos pueden empezar con `APP_USR`), así que no se distinguen por el prefijo: la señal es `live_mode` en el pago.

### 4.6 Pruebas automáticas

- No se llama a Mercado Pago en las pruebas. El SDK usa el `fetch` global: se reemplaza por uno que responde lo que corresponde cuando la URL empieza con `https://api.mercadopago.com` y deja pasar el resto.
- Para firmar los avisos de prueba se usa la misma plantilla de 4.3 con un `MP_WEBHOOK_SECRETO` de prueba.
- Casos: monto ignorado desde el navegador; boleta ajena o ya pagada; firma inválida (401 y nada cambia); aviso aprobado (pago y boleta actualizados y auditados); mismo aviso dos veces; monto distinto; segundo pago aprobado en la misma boleta; rechazo y luego aprobación con la misma referencia, y en orden inverso; falla de la API de Mercado Pago (500 y evento sin procesar).

## 5. Ajustes al diseño actual

1. **Varios pagos por una misma preferencia.** Si el comprador es rechazado y reintenta en el mismo checkout, es probable que Mercado Pago cree otro pago con la misma `external_reference`. `pagos.mp_pago_id` guarda el pago que decide el estado; todos los avisos quedan en `eventos_mercadopago`. Hay que confirmarlo en la prueba (rechazo con `FUND` y luego `APRO`).
2. **Eventos con firma inválida** se guardan sin `id_solicitud` (4.3).
3. **Pagos duplicados** (dos pestañas pagando la misma boleta): auditoría y reembolso manual. Lo evita en parte reutilizar el pago abierto en el paso 2 del flujo.
4. **Respaldo por consulta** (paso 7): no estaba en el diseño. No cambia el principio de la decisión AD-5 porque también consulta a la API con el token del servidor.
5. **Documentos:** la Arquitectura y el documento de gestión ya entregados no se contradicen. Al terminar el ciclo se actualizan la fila «Pagos» de la sección 14.8 y las HU-14 y HU-15.

## 6. Pruebas con Mercado Pago

Tarjetas de prueba (página de pruebas del sitio de Chile). Vencimiento 11/30 en todas.

| Tipo | Marca | Número | Código |
|---|---|---|---|
| Crédito | Mastercard | 5416 7526 0258 2580 | 123 |
| Crédito | Visa | 4168 8188 4444 7115 | 123 |
| Crédito | American Express | 3757 781744 61804 | 1234 |
| Débito | Mastercard | 5241 0198 2664 6950 | 123 |
| Débito | Visa | 4023 6535 2391 4373 | 123 |

El resultado lo define el **nombre del titular**:

| Nombre | Resultado |
|---|---|
| `APRO` | Aprobado (documento: *otro* 123456789) |
| `CONT` | Pendiente de pago |
| `OTHE` | Rechazado por error general (documento: *otro* 123456789) |
| `FUND` | Rechazado por monto insuficiente |
| `SECU` | Rechazado por código de seguridad inválido |
| `CALL`, `EXPI`, `FORM`, `LOCK`, `DUPL`, `BLAC` | Otros rechazos |

Prueba extremo a extremo:

1. Entrar como `cliente@conexsur.cl`, abrir *Pagos* y pulsar *Pagar con Mercado Pago*.
2. En una ventana de incógnito, iniciar sesión en Mercado Pago con el comprador de prueba y pagar con la Mastercard de crédito, titular `APRO`.
3. Al volver, el portal muestra el pago recibido y la boleta aparece pagada. En la base: `pagos.estado = 'aprobado'` y una fila en `eventos_mercadopago` con `firma_valida = true`.
4. Repetir con `CONT` (queda pendiente) y con `FUND` (rechazado) y luego reintentar con `APRO` en la misma boleta.
5. Guardar capturas de cada paso como evidencia de las pruebas del Ciclo 2.

Si el aviso no llega: el túnel cayó o la URL cambió (el respaldo por consulta cubre este caso en el portal). Si la firma no valida: revisar que la clave secreta sea la del modo correcto, sin espacios, y que `data.id` se tome de la query.

## 7. Paso a producción (Ciclo 3)

Según la página de Chile de paso a producción:

1. Activar las credenciales de producción en *Tus integraciones* (*Credenciales > Producción*): elegir la industria, indicar el sitio web, aceptar los términos y resolver el reCAPTCHA.
2. Reemplazar el Access Token y la clave pública de prueba por los de producción.
3. Certificado SSL obligatorio (el plan ya contempla Let's Encrypt) y checkout servido por HTTPS.
4. Registrar la URL de producción del webhook en el panel y copiar la clave secreta que se genere.
5. Recomendado por Mercado Pago: la medición de calidad de la integración.

Recomendación: que la cuenta de producción sea del dueño del negocio y no de un integrante.

## 8. Plan de trabajo (tarjetas del Ciclo 2, WIP máximo 2)

| Orden | Historia | Tarjeta |
|---|---|---|
| 1 | HU-14 | Preparar cuenta, aplicación, credenciales de prueba, comprador de prueba y túnel; confirmar los puntos no verificados de la sección 9. |
| 2 | HU-14 | Adaptador de Mercado Pago con pruebas de `fetch` simulado. |
| 3 | HU-14 | Migración 003 y módulo `pagos`: endpoint Pagar. |
| 4 | HU-15 | Webhook: firma, registro de eventos y respuesta. |
| 5 | HU-15 | Regla de confirmación (transacción, idempotencia, duplicados) con pruebas automáticas. |
| 6 | HU-14 | Pantalla de retorno, botón Pagar habilitado y respaldo por consulta. |
| 7 | HU-14, HU-15 | Prueba extremo a extremo con tarjetas de prueba, capturas y actualización de la documentación. |

## 9. Pendiente de confirmar

| Tema | Estado |
|---|---|
| Comisión de Mercado Pago en Chile | No verificada: no pude abrir la página de costos. Se ve en el panel de la cuenta o en el sitio de Chile. No ponerla en documentos sin confirmarla. |
| `back_urls` con `localhost` y `auto_return` | No verificado. Si Mercado Pago rechaza la URL local, usar un segundo túnel para el cliente o quitar `auto_return` en desarrollo. |
| Que el aviso enviado por `notification_url` venga firmado con la clave del panel | No verificado. Se comprueba en la primera prueba; si no valida, usar solo la URL del panel. |
| Reintento de pago en el mismo checkout con la misma `external_reference` | No verificado (sección 5, punto 1). |
| Medios de pago habilitados en Chile para Checkout Pro | No verificado. Se ve en el checkout de prueba. |
| Cuenta de producción: quién la crea y qué verificación de identidad pide Mercado Pago | No verificado. Definir antes del Ciclo 3. |
| Páginas en español del sitio de Chile | No se pudieron abrir desde el entorno de trabajo. Se usaron las páginas en inglés de Chile y las de otros países del mismo producto. Conviene hojear la versión de Chile al crear la aplicación. |

## 10. Fuentes

- Webhooks: configuración, respuesta en 22 s, reintentos cada 15 min, tópicos y consulta del pago. [mercadopago.com.ar](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks)
- Preferencias de pago: concepto y SDK. [mercadopago.com.ar](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/create-payment-preference)
- Compras de prueba, tarjetas y nombres de titular (Chile). [mercadopago.cl](https://www.mercadopago.cl/developers/en/docs/checkout-pro/integration-test/test-purchase)
- Paso a producción (Chile). [mercadopago.cl](https://www.mercadopago.cl/developers/en/docs/checkout-pro/go-to-production)
- Requisitos de Checkout Pro (Chile). [mercadopago.cl](https://mercadopago.cl/developers/en/docs/checkout-pro/requirements)
- Checkout Pro vía Orders: visión general y países. [docs02.mercadopago.com.pe](https://docs02.mercadopago.com.pe/developers/en/docs/checkout-pro-orders/overview)
- Crear una orden. [mercadopago.com.co](https://www.mercadopago.com.co/developers/en/docs/checkout-pro-orders/create-order.md)
- Estados de un pago. [mercadopago.com.co](https://www.mercadopago.com.co/developers/es/docs/checkout-api-payments/response-handling/query-results.md)
- Entorno de desarrollo y credenciales de prueba. [mercadopago.com.ar](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro/configure-development-enviroment)
- SDK oficial `mercadopago` 3.6.1: código fuente del paquete publicado en npm (firma, preferencias, pagos, opciones de solicitud). [github.com/mercadopago/sdk-nodejs](https://github.com/mercadopago/sdk-nodejs)
