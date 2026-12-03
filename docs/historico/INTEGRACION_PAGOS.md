# Pagos de CONEXSUR: transferencia con comprobante y efectivo (HU-14 y HU-15)

Versión del 16 de noviembre de 2026. Reemplaza el diseño con Mercado Pago (guía `INTEGRACION_MERCADOPAGO.md` del 18 de octubre), que se descartó.

## 1. Decisión

Mercado Pago y Webpay exigen cumplir condiciones comerciales para habilitar el servicio en producción, y el equipo decidió no depender de ellas. Se reemplazan por dos métodos que no dependen de un tercero:

1. **Transferencia bancaria con comprobante.** El cliente transfiere el monto exacto, sube el comprobante y el administrador lo compara con la cartola del banco.
2. **Efectivo.** Solo se recibe cuando el técnico o el administrador está en el domicilio del cliente, que entrega un recibo en papel con folio.

La historia HU-14 pasa de «Pagar con Mercado Pago» a «Pagar por transferencia o efectivo», y HU-15 de «Confirmar pagos por notificación verificada» a «Validar pagos». El cambio se registra como ajuste a la propuesta en el informe.

## 2. Principio de diseño

Ningún pago pasa a aprobado solo porque llegó una imagen. Una captura se puede editar o ser de otra transferencia, así que la única fuente confiable es la cartola del banco. El sistema ordena los datos para que el administrador verifique en pocos segundos y evita las trampas más comunes (comprobantes reutilizados, montos distintos, boletas ya pagadas). Todo cambio de estado exige a una persona con rol de administrador y queda en la auditoría. Un pago nunca se borra.

## 3. Flujo de la transferencia

1. El administrador genera las boletas del mes (`POST /api/boletas/generar`). Cada boleta tiene un código visible, por ejemplo `CNX-000123`.
2. En el portal, el cliente elige una o varias boletas. El sistema le muestra los datos de la cuenta, el monto exacto y la glosa que debe escribir en la transferencia (los códigos de las boletas).
3. El cliente sube el comprobante (JPG, PNG o PDF de hasta 5 MB) e informa banco, número de operación y fecha. El pago queda **en revisión** y la boleta sigue pendiente.
4. El administrador abre «Pagos», ve el comprobante y compara con su cartola: monto exacto, glosa y número de operación.
5. Decide:
   - **Aprobar.** Las boletas pasan a pagadas.
   - **Rechazar**, con motivo. El cliente lo ve en el portal y puede enviar otro comprobante, hasta 3 intentos por boleta.
   - **Marcar comprobante falso (fraude)**, con motivo. Se corta el servicio del cliente y se recomienda enviar un técnico al domicilio.
6. Si el pago aprobado fue un error, se **anula** con motivo y las boletas vuelven a quedar por cobrar.

«No coincide» y «falso» son casos distintos. Un monto distinto, una glosa mal escrita o una transferencia que aún no llega se rechazan; solo el administrador marca fraude, cuando confirmó que el comprobante no corresponde a una transferencia real.

## 4. Flujo del efectivo

1. El técnico o el administrador está en el domicilio y recibe el dinero.
2. Llena un recibo en papel con folio, firmado por ambos, y se lo entrega al cliente.
3. Registra el cobro en el sistema con el folio, las boletas y, si quiere, una foto del recibo. El folio no se puede repetir.
4. Si lo registra el **administrador**, queda aprobado de inmediato. Si lo registra un **técnico**, queda **por rendir** hasta que el administrador confirme que recibió el dinero.

## 5. Estados de un pago

| Estado | Significado | Siguiente estado posible |
|---|---|---|
| `en_revision` | Transferencia reportada, falta compararla con la cartola | aprobado, rechazado, fraude |
| `por_rendir` | Efectivo recibido por un técnico, falta que lo entregue | aprobado, rechazado |
| `aprobado` | Confirmado; las boletas quedan pagadas | anulado, fraude |
| `rechazado` | No coincide; el cliente puede reintentar | final |
| `anulado` | Se aprobó por error | final |
| `fraude` | Comprobante falso confirmado | final |

## 6. Reglas que garantiza la base de datos

Están en `server/db/003_pagos_manuales.sql` y no dependen del código del servidor:

- Una boleta tiene como máximo un pago vigente (en revisión, por rendir o aprobado).
- Un número de operación por banco y un comprobante (hash SHA-256) no se reutilizan mientras el pago siga vivo. Si se rechazó, el cliente puede volver a enviarlo corregido.
- El folio de un recibo en efectivo no se repite, ni siquiera si el pago se anula.
- Los estados solo cambian por las transiciones de la sección 5.
- Rechazar, anular o marcar fraude exige un motivo.
- Una transferencia exige número de operación, banco y comprobante; un pago en efectivo exige folio.
- Una transferencia puede pagar varias boletas (tabla `pago_boletas`) y el monto debe ser exactamente la suma de ellas.

## 7. Endpoints

| Método y ruta | Quién | Para qué |
|---|---|---|
| `POST /api/boletas/generar` | administrador | Genera las boletas de un mes (una por cliente activo con plan; no duplica) |
| `GET /api/boletas?clienteId=` | administrador, técnico | Boletas de un cliente, para registrar un cobro |
| `GET /api/pagos/instrucciones` | cliente | Datos de la cuenta y reglas de la transferencia |
| `GET /api/pagos/mios` | cliente | Sus pagos y el motivo de los rechazos |
| `POST /api/pagos/comprobantes` | cliente, técnico, administrador | Sube el archivo (el cuerpo es el binario) |
| `POST /api/pagos/transferencia` | cliente | Reporta una transferencia |
| `POST /api/pagos/efectivo` | administrador, técnico | Registra un cobro en efectivo |
| `GET /api/pagos` y `GET /api/pagos/:id` | administrador | Lista y detalle |
| `GET /api/pagos/:id/comprobante` | administrador, dueño del pago | Entrega el archivo |
| `POST /api/pagos/:id/aprobar`, `rechazar`, `anular`, `fraude` | administrador | Revisión |

## 8. Configuración

La cuenta que recibe las transferencias se define en `server/.env` y se muestra en el portal. Reemplaza las variables `MP_*`:

```
TRANSFERENCIA_BANCO=
TRANSFERENCIA_TIPO_CUENTA=
TRANSFERENCIA_NUMERO=
TRANSFERENCIA_TITULAR=
TRANSFERENCIA_RUT=
TRANSFERENCIA_CORREO=
```

Los valores por defecto son de ejemplo. Antes de la prueba de aceptación hay que poner los datos reales de CONEXSUR.

## 9. Seguridad

- Los comprobantes se guardan en la base de datos, no en una carpeta pública, y solo los entrega la API a quien tiene permiso.
- Se valida el tipo real del archivo por su firma, no por la extensión o el encabezado, y se limita a 5 MB y a 30 subidas cada 15 minutos.
- El servidor calcula el monto desde las boletas; el cliente solo confirma que coincide.
- Los comprobantes contienen RUT y datos bancarios del cliente, por lo que solo los ve el administrador y el dueño del pago.

## 10. Limitaciones

- La verificación final es humana, contra la cartola. No hay conciliación automática.
- No se eliminan los metadatos de las imágenes (por ejemplo la ubicación); se mitiga con el almacenamiento privado.
- El recibo del sistema es interno y no reemplaza la boleta electrónica del SII.
- No hay cobro automático. Un cargo recurrente a una tarjeta lo hace un proveedor de pagos, que exige abrir una cuenta de comercio con él; es la misma barrera que llevó a descartar Mercado Pago. Queda como trabajo futuro. El modelo ya separa el método de pago, de modo que un tercer método se agregaría sin rehacer lo anterior.
- El corte de servicio por fraude cambia el estado en el sistema; el corte en la red lo hace una persona.

## 11. Trabajo futuro

1. Importar la cartola del banco (Excel o CSV) y cruzarla por monto, fecha y glosa para sugerirle coincidencias al administrador.
2. Generar las boletas cada mes sin usar el botón, con recordatorios antes y después del vencimiento.
3. Cobro automático con tarjeta, si CONEXSUR consigue una cuenta de comercio con un proveedor.
