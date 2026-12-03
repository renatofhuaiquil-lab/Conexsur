# Modelo de pagos

Cómo funcionan los pagos de CONEXSUR desde el 5 de noviembre de 2026: pagos **manuales**, sin pasarela, con revisión de un administrador. Este documento describe el diseño, los estados, las reglas y los controles contra el fraude, y señala en qué archivo está cada cosa.

**Versión:** 1 de diciembre de 2026. Corresponde a las historias HU-14 (pagar por transferencia) y HU-15 (revisar y registrar pagos) y al hallazgo H2 (generación de boletas). Las pruebas que lo verifican están en [PRUEBAS.md](PRUEBAS.md).

## Índice

1. [Por qué pagos manuales](#1-por-qué-pagos-manuales)
2. [Visión general](#2-visión-general)
3. [Boletas](#3-boletas)
4. [Transferencia con comprobante](#4-transferencia-con-comprobante)
5. [Efectivo con recibo](#5-efectivo-con-recibo)
6. [Revisión del administrador](#6-revisión-del-administrador)
7. [Estados y transiciones](#7-estados-y-transiciones)
8. [Controles contra el fraude y los errores](#8-controles-contra-el-fraude-y-los-errores)
9. [Qué garantiza cada capa](#9-qué-garantiza-cada-capa)
10. [Configuración](#10-configuración)
11. [Auditoría](#11-auditoría)
12. [Límites del diseño](#12-límites-del-diseño)

## 1. Por qué pagos manuales

El diseño inicial usaba Webpay y después Mercado Pago (Checkout Pro). El 5 de noviembre de 2026 se descartó, porque ambos proveedores exigen un comercio habilitado y un sitio con HTTPS para cobrar a clientes reales, y el proyecto no tenía ninguna de las dos cosas. Se reemplazó por dos formas de pago que no dependen de un tercero: una transferencia bancaria con comprobante y el efectivo contra un recibo en papel.

Se conservó lo que importa de un cobro seguro: el servidor decide el monto, ningún pago se aprueba sin una persona que lo revise, y todo queda registrado. Lo que se perdió es la confirmación automática: una persona compara cada comprobante con la cartola del banco.

El diseño anterior (tablas `pagos` y `eventos_mercadopago` de la migración 001) se retiró en la migración 003. Los documentos que lo describen están en [`historico/`](historico/).

## 2. Visión general

![Estados del pago](diagramas/06_estados_pago.png)

| Actor | Qué puede hacer con los pagos |
|---|---|
| Cliente | Ver las instrucciones de transferencia, subir un comprobante, informar una transferencia por una o varias boletas y ver el estado de sus pagos. |
| Técnico | Registrar el cobro en efectivo en el domicilio; queda *por rendir*. Puede adjuntar la foto del recibo. |
| Administrador | Generar las boletas del mes, registrar efectivo (queda *aprobado*), aprobar, rechazar, anular o marcar como fraude, y ver el comprobante de cualquier pago. |

Un pago nunca se borra. Se rechaza, se anula o se marca como fraude, y la acción queda en la auditoría.

## 3. Boletas

El administrador genera las boletas de un mes con `POST /boletas/generar` (`{ "periodo": "2026-12" }`):

- Crea **una boleta por cliente con el servicio activo y un plan asignado**; los clientes cortados o sin plan no se facturan.
- El monto es el precio del plan y **vence el día 10** del mes.
- Es **idempotente**: si la boleta del cliente para ese mes ya existe, no se duplica (lo garantiza la restricción única `(cliente_id, periodo)`).
- No se pueden generar boletas más allá del mes siguiente.
- Cada boleta tiene un código legible, `CNX-000123`, que el cliente escribe en la glosa de la transferencia.

## 4. Transferencia con comprobante

Flujo del cliente (diagrama de secuencia en [`diagramas/08_secuencia_pago.png`](diagramas/08_secuencia_pago.png)):

![Secuencia del pago por transferencia](diagramas/08_secuencia_pago.png)

1. El portal muestra los datos de la cuenta de CONEXSUR y las reglas (`GET /pagos/instrucciones`).
2. El cliente transfiere **el monto exacto** de la boleta, o la suma de las boletas que paga, y escribe el código de la boleta en la glosa.
3. Sube la captura o el PDF del comprobante (`POST /pagos/comprobantes`). El servidor acepta JPG, PNG o PDF de hasta 5 MB, comprueba que los primeros bytes del archivo correspondan al tipo declarado y guarda el archivo con su hash SHA-256.
4. Informa la transferencia (`POST /pagos/transferencia`): boletas, monto, número de operación (4 a 30 caracteres), banco de origen, fecha de la transferencia y el comprobante.
5. El servidor valida todo dentro de una transacción (ver reglas abajo) y crea el pago en estado **`en_revision`**. La boleta sigue *pendiente*.
6. Un administrador compara el comprobante con la cartola del banco y lo **aprueba**, lo **rechaza con motivo** o lo **marca como fraude**.

**Reglas de la transferencia** (`pagos.servicio.js`, `reportarTransferencia`):

| Regla | Si no se cumple |
|---|---|
| Las boletas son del cliente de la sesión y existen. | `404` «Alguna boleta no existe o no pertenece al cliente.» |
| Ninguna boleta está pagada. | `409` «Alguna de las boletas ya está pagada.» |
| El monto es exactamente la suma de las boletas. | `400` «El monto debe ser exactamente $19.990.» |
| La fecha no es futura ni de hace más de 60 días. | `400` |
| Ninguna boleta alcanzó el máximo de 3 rechazos. | `409` «Esta boleta superó el máximo de intentos. Contacta a CONEXSUR.» |
| El comprobante lo subió el mismo cliente y no se usó en otro pago. | `404` o `409` |
| El número de operación no está registrado en otro pago vivo del mismo banco. | `409` (índice único) |
| La boleta no tiene ya un pago en revisión o aprobado. | `409` (índice único) |

## 5. Efectivo con recibo

El efectivo solo se recibe cuando un técnico o el administrador está en el domicilio del cliente, con un **recibo en papel con folio**.

1. Quien recibe el dinero lo registra con `POST /pagos/efectivo`: cliente, boletas, monto exacto, folio del recibo, fecha (por defecto hoy) y, opcionalmente, la foto del recibo.
2. Si lo registra el **administrador**, el pago queda **`aprobado`** y las boletas **pagadas** en la misma transacción, porque él mismo recibió el dinero.
3. Si lo registra un **técnico**, el pago queda **`por_rendir`**: el técnico tiene el dinero y debe entregarlo («rendirlo»). Las boletas siguen pendientes hasta que el administrador **confirme** que lo recibió (aprobar) o lo rechace.

El folio del recibo no se puede repetir nunca, ni siquiera si el pago se anula. El efectivo no pasa por el máximo de rechazos: es la vía para quien llegó al tercer rechazo de una transferencia y debe contactar a CONEXSUR.

## 6. Revisión del administrador

| Acción | Endpoint | Desde | Hacia | Motivo | Efecto en las boletas | Otros efectos |
|---|---|---|---|---|---|---|
| Aprobar | `POST /pagos/:id/aprobar` | `en_revision`, `por_rendir` | `aprobado` | No | Quedan `pagadas`. | Si el cliente estaba cortado y ya no debe nada, la respuesta trae `sugerirReactivar: true`. |
| Rechazar | `POST /pagos/:id/rechazar` | `en_revision`, `por_rendir` | `rechazado` | Obligatorio | Siguen por cobrar. | El cliente ve el motivo y puede reintentar, hasta 3 rechazos por boleta. |
| Anular | `POST /pagos/:id/anular` | `aprobado` | `anulado` | Obligatorio | Vuelven a `pendiente` (o `vencida` si ya pasó el plazo). | Corrige un pago aprobado por error. |
| Marcar fraude | `POST /pagos/:id/fraude` | `en_revision`, `aprobado` (solo transferencias) | `fraude` | Obligatorio | Si estaba aprobado, vuelven por cobrar. | Corta el servicio del cliente y recomienda enviar un técnico al domicilio. |

Cada acción se ejecuta en una transacción que primero **bloquea la fila del pago** (`SELECT ... FOR UPDATE`): si dos administradores actúan sobre el mismo pago a la vez, solo uno tiene éxito y el otro recibe `409`. El experimento de concurrencia 4 lo comprueba.

## 7. Estados y transiciones

| Estado | Significado | ¿Final? |
|---|---|---|
| `en_revision` | Transferencia informada; falta compararla con la cartola. | No |
| `por_rendir` | Efectivo recibido por un técnico; falta que el administrador confirme la entrega. | No |
| `aprobado` | Pago confirmado; las boletas están pagadas. | No (puede anularse o marcarse como fraude) |
| `rechazado` | El administrador no lo aceptó. Exige motivo. | Sí |
| `anulado` | Un pago aprobado se dejó sin efecto. Exige motivo. | Sí |
| `fraude` | Comprobante falso o inexistente. Exige motivo. | Sí |

```text
en_revision -> aprobado | rechazado | fraude
por_rendir  -> aprobado | rechazado
aprobado    -> anulado | fraude
rechazado, anulado y fraude son finales
```

Estas transiciones las valida el servicio (`ACCIONES` en `pagos.servicio.js`) **y** el disparador `trg_pagos_transicion` de la base de datos: aunque otro código intentara saltarse el servicio, PostgreSQL rechazaría una transición no permitida con el error `23514`.

Un pago `en_revision`, `por_rendir` o `aprobado` es **vigente**: ocupa sus boletas. Uno `rechazado`, `anulado` o `fraude` las libera. El disparador `trg_pagos_vigencia` mantiene esa marca en `pago_boletas.vigente`.

## 8. Controles contra el fraude y los errores

| Riesgo | Control | Dónde |
|---|---|---|
| El cliente informa un monto distinto al de la boleta. | El servidor calcula el total de las boletas y rechaza cualquier otro valor. | `cargarBoletas` |
| Se reutiliza el mismo comprobante en otro pago. | Hash SHA-256 del contenido y índice único parcial sobre los pagos vivos. | `uq_pagos_comprobante` |
| Se reutiliza el número de operación. | Índice único parcial por banco y número, sobre los pagos vivos. | `uq_pagos_operacion` |
| Se sube un archivo que no es una imagen o un PDF. | Tipo permitido, tamaño máximo y comprobación de la firma real del archivo. | `subirComprobante`, `comprobantes_tipo_check` |
| Dos pagos simultáneos por la misma boleta. | Índice único parcial `uq_boleta_pago_vigente`: solo uno pasa y el otro recibe `409`. | Base de datos |
| Se usa el comprobante de otra persona. | El comprobante debe haberlo subido el mismo usuario que informa el pago. | `comprobanteUsable` |
| Se paga una boleta ajena. | Las boletas se buscan por cliente de la sesión. | `repo.boletasDeCliente` |
| Se insiste con comprobantes falsos. | Máximo 3 rechazos por boleta; después hay que contactar a CONEXSUR. | `MAX_RECHAZOS_POR_BOLETA` |
| Un comprobante resulta falso. | El administrador lo marca como fraude: se corta el servicio, las boletas vuelven por cobrar y el número de operación y el comprobante quedan bloqueados para siempre. | `resolverPago` |
| Un recibo en efectivo se registra dos veces. | Folio único, aunque el pago se anule. | `uq_pagos_folio_recibo` |
| El administrador se equivoca al aprobar. | Se puede anular con motivo; la boleta vuelve a quedar por cobrar. | `anular` |
| Alguien ve un comprobante ajeno. | Solo el administrador, quien registró el pago y el cliente dueño; sin caché del navegador. | `obtenerComprobante` |

## 9. Qué garantiza cada capa

| Capa | Garantiza |
|---|---|
| Esquema zod (`pagos.esquemas.js`) | Forma de la entrada: boletas sin repetir, montos enteros positivos, número de operación y folio con caracteres válidos y en mayúsculas, fechas reales, motivo de 5 a 300 caracteres. |
| Servicio (`pagos.servicio.js`) | Reglas de negocio y transacción: pertenencia, monto exacto, fecha, máximo de rechazos, quién puede registrar efectivo, qué acción admite cada estado, corte del servicio por fraude y auditoría. |
| Base de datos (`003_pagos_manuales.sql`) | Datos obligatorios según el método, motivo obligatorio, revisión registrada, unicidad de operación, comprobante, folio y pago vigente, y transiciones válidas. Rige aunque el servicio falle. |

El script `docs/verificacion/restricciones_bd.sql` intenta romper 11 de estas reglas de pagos directamente en SQL y comprueba que PostgreSQL las rechace; los experimentos 3 y 4 de `server/tests/verificacion/concurrencia.js` lanzan solicitudes simultáneas por la misma boleta y sobre el mismo pago. Ver [PRUEBAS.md](PRUEBAS.md).

## 10. Configuración

Parámetros fijos en `server/src/config/pagos.js`:

| Constante | Valor | Uso |
|---|---|---|
| `DIA_VENCIMIENTO` | 10 | Día del mes en que vencen las boletas generadas. |
| `MAX_RECHAZOS_POR_BOLETA` | 3 | Rechazos tras los cuales la boleta exige contactar a CONEXSUR. |
| `TAMANO_MAX_COMPROBANTE` | 5 MB | Tamaño máximo de un comprobante. |
| `DIAS_MAX_ANTIGUEDAD_PAGO` | 60 | No se acepta un pago con fecha de hace más de 60 días. |
| `TIPOS_COMPROBANTE` | `image/jpeg`, `image/png`, `application/pdf` | Tipos aceptados. |

Datos de la cuenta que recibe las transferencias, en variables de entorno (se muestran al cliente con `GET /pagos/instrucciones`):

| Variable | Ejemplo en desarrollo |
|---|---|
| `TRANSFERENCIA_BANCO` | `Banco de ejemplo` |
| `TRANSFERENCIA_TIPO_CUENTA` | `Cuenta corriente` |
| `TRANSFERENCIA_NUMERO` | `00000000` |
| `TRANSFERENCIA_TITULAR` | `CONEXSUR SpA` |
| `TRANSFERENCIA_RUT` | `00.000.000-0` |
| `TRANSFERENCIA_CORREO` | `pagos@conexsur.example` |

En Docker Compose las seis son obligatorias: si falta alguna, el servicio `api` no inicia. El archivo `.env.example` trae el valor `COMPLETAR`, que **debe reemplazarse por los datos bancarios reales de CONEXSUR** antes de publicar: Compose no lo detecta y los clientes verían ese texto como dato bancario. Los datos de las pruebas y de la demostración son de ejemplo.

## 11. Auditoría

Cada paso del flujo deja un registro en la tabla `auditoria`:

| Acción registrada | Cuándo |
|---|---|
| `boleta.generar` | El administrador genera las boletas de un mes (con la cantidad creada). |
| `comprobante.subir` | Se sube un comprobante (tipo y tamaño). |
| `pago.reportar_transferencia` | El cliente informa una transferencia (monto y boletas). |
| `pago.registrar_efectivo` | Se registra un cobro en efectivo (monto, folio y estado inicial). |
| `pago.aprobar`, `pago.rechazar`, `pago.anular`, `pago.fraude` | Revisión del administrador, con el estado anterior, el nuevo y el motivo. |
| `cliente.cambiar_estado` | Se corta el servicio por fraude (con el origen `fraude` y el pago). |

Cada registro lleva el usuario, la entidad, el detalle en JSON y la fecha. El registro y el cambio del pago ocurren en la misma transacción: no puede quedar un cambio sin su auditoría.

## 12. Límites del diseño

- **No hay conciliación automática con el banco.** La comparación del comprobante con la cartola la hace una persona; la calidad del control depende de ella.
- **El fraude corta el servicio de inmediato**, pero no crea la visita técnica: solo recomienda enviarla.
- **No hay notificaciones.** El cliente ve el estado y el motivo del rechazo al abrir el portal; no recibe correos ni mensajes.
- **El máximo de rechazos es por boleta, no por cliente.**
- **El sistema no está desplegado ni se probó con un banco ni con clientes reales.** Los pagos se verificaron con datos de demostración, con las 34 pruebas del módulo (12 de HU-14, 15 de HU-15, 3 de boletas y 4 de integridad de la base; ver [PRUEBAS.md](PRUEBAS.md)) y con los casos QA-19 a QA-22 de la revisión cruzada. No se hicieron transferencias ni cobros reales.

## Documentos relacionados

[API.md](API.md) · [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) · [ARQUITECTURA.md](ARQUITECTURA.md) · [REVISION_CRUZADA.md](REVISION_CRUZADA.md)
