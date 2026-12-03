# Pruebas y verificación

Este documento describe cómo se verificó CONEXSUR, qué resultado se obtuvo en cada nivel y qué no se verificó. Los números corresponden a la ejecución del 1 de diciembre de 2026 (Node.js 22.23.4 y PostgreSQL 16.15); las pruebas automáticas y la comprobación en navegador de las mejoras M-01 a M-04 se ejecutaron el 2 de diciembre sobre el estado actual del código. Las salidas completas están en `docs/evidencias/` y `docs/verificacion/` (sección 14).

Documentos relacionados: [ARQUITECTURA.md](ARQUITECTURA.md), [API.md](API.md), [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md), [PAGOS.md](PAGOS.md) y [REVISION_CRUZADA.md](REVISION_CRUZADA.md).

## 1. Resumen

| Nivel | Qué verifica | Cantidad | Resultado |
| --- | --- | :---: | --- |
| Unitarias | Dígito verificador del RUT y hash de claves. | 2 | Aprobadas |
| Integración de API y base de datos | Inicio de sesión, roles, clientes, agenda, portal, resumen, boletas, pagos, paginación y las mejoras M-01 a M-04 (cierre y cancelación de visitas, catálogo, pedidos), sobre PostgreSQL real. | 91 | Aprobadas (93 con las unitarias: 0 fallidas, 0 omitidas, unos 8 s) |
| Restricciones de la base de datos | Reglas de integridad que la base debe rechazar aunque el código falle. | 16 | 16 rechazos esperados |
| Concurrencia | Solicitudes simultáneas contra la API: solo una puede ganar. | 4 experimentos | Aprobados en 3 de 3 ejecuciones; control positivo y control negativo hechos sobre el experimento 1 |
| Revisión cruzada | Casos manuales sobre el sistema en ejecución (navegador y base de datos). | 22 casos | 22 de 22 en dos rondas. **Los ejecutó Claude (IA), no los integrantes** |
| Calidad del código | ESLint, Prettier, compilación del cliente y `npm audit`. | 7 | Sin errores; 0 vulnerabilidades en servidor y cliente |
| Análisis estático de seguridad | `eslint-plugin-security` sobre el servidor y el cliente (sección 11.2). | 24 advertencias | 0 errores; las 24 advertencias se revisaron una por una y se descartaron (0 vulnerabilidades confirmadas) |
| Prueba de carga local | 50 conexiones simultáneas contra 7 endpoints de lectura de la API (sección 11.3). | 7 endpoints | Todas las respuestas 2xx; percentil 99 de hasta 83 ms. Una sola máquina y datos de demostración |
| Prueba de humo del cliente web | Navegador real: 3 roles, 10 pantallas, redirecciones y favicon (sección 11.4). | 22 comprobaciones | 22 de 22; sin errores de consola. No es una prueba unitaria |
| Recorrido en video | Pantallas de cliente, administrador y técnico en funcionamiento. | 1 | 4 min 51 s, sin audio (`docs/video/demo_conexsur_v2.mp4`) |
| Prueba de aceptación (UAT) | Validación con CONEXSUR (HU-21). | — | **Pendiente: no se realizó** |

Las pruebas unitarias y de integración suman 93. Los 22 casos manuales no reemplazan la revisión que cada integrante debe hacer sobre el trabajo del otro (definición de terminado del equipo); por eso las 10 historias implementadas siguen en la columna Pruebas (QA) del tablero y ninguna está en Terminado.

## 2. Estrategia

Cada regla se verifica en el lugar donde se aplica:

- **Reglas de negocio y permisos.** Pruebas de integración: cada una hace peticiones HTTP reales a la aplicación Express y revisa la respuesta y, cuando importa, el estado que quedó en la base.
- **Reglas de integridad.** La base las hace cumplir con restricciones, índices únicos parciales y un disparador. Se verifican intentando violarlas directamente con SQL, sin pasar por el código de la API (sección 7).
- **Concurrencia.** Solicitudes simultáneas contra la API real, para comprobar que la base deje pasar solo una (sección 8).
- **Pantallas y flujos.** Revisión cruzada en el navegador sobre el sistema en ejecución, con consultas a PostgreSQL para comprobar el efecto (sección 9). El cliente web no tiene pruebas unitarias ni de componentes; solo la prueba de humo de la sección 11.4.

Las pruebas usan una base PostgreSQL real y no una simulada: las restricciones, los disparadores y los bloqueos son parte de lo que se quiere comprobar.

## 3. Entorno de prueba

| Elemento | Detalle |
| --- | --- |
| Ejecutor | `node:test`, incluido en Node.js 22 o superior. No hay dependencias de prueba. |
| Base de datos | PostgreSQL 16 real, en una base aparte (`conexsur_test`) definida en `server/.env.test`. Nunca la base de desarrollo. |
| Aislamiento | Cada archivo de prueba aplica las migraciones y vacía las tablas de negocio (`TRUNCATE … RESTART IDENTITY CASCADE`) antes de empezar (`prepararBd`, en `server/tests/ayudas.js`). |
| Orden de ejecución | Un archivo a la vez (`--test-concurrency=1`), porque todos comparten la misma base. |
| Servidor HTTP | Cada archivo levanta la aplicación en un puerto libre y la consulta con `fetch`, con una cookie de sesión por usuario (`crearCliente`, en `ayudas.js`). |
| Datos | Los crea cada archivo (usuarios, clientes, visitas, boletas). No se usa la semilla de demostración ni hay datos reales. |
| Zona horaria | Las reglas de agenda y de boletas usan la hora de Chile (America/Santiago). |

> Las pruebas **borran** los datos de la base indicada en `.env.test`. Si `DATABASE_URL` apunta a la base de desarrollo, se pierden sus datos.

## 4. Cómo ejecutar cada nivel

Requisitos: Node.js 22 o superior y PostgreSQL 16. Desde la raíz del repositorio:

```bash
# 4.1 Pruebas automáticas (93)
cd server
npm ci
createdb conexsur_test                 # o: psql -c "CREATE DATABASE conexsur_test"
cp .env.test.example .env.test         # completar DATABASE_URL con tu usuario y clave
npm test

# 4.2 Experimentos de concurrencia (4), en la misma carpeta y con la misma base de pruebas
node --env-file=.env.test tests/verificacion/concurrencia.js

# 4.3 Restricciones de la base (16), en la misma carpeta: base vacía, migraciones y script
createdb conexsur_verif
DATABASE_URL=postgresql://USUARIO:CLAVE@localhost:5432/conexsur_verif npm run migrar
psql -q -d conexsur_verif -f ../docs/verificacion/restricciones_bd.sql

# 4.4 Calidad del código: servidor (misma carpeta) y cliente
npm run lint && npm run format:check && npm audit
cd ../client
npm ci && npm run lint && npm run format:check && npm run build && npm audit
```

Notas:

- `npm test` termina con `# pass 93` y `# fail 0`. La duración es de unos 8 segundos.
- En 4.3, `npm run migrar` aplica los cuatro archivos de `server/db` (001, 002, 003 y 004) y el script revierte todo al final; no deja datos. Cada prueba debe mostrar un `ERROR` (es el resultado esperado) y al final debe aparecer «Reenvio aceptado» (control positivo). Con `-f`, `psql` antepone el archivo y la línea a cada mensaje de error; el resto de la salida es la de `docs/verificacion/restricciones_bd_salida.txt`.
- La revisión cruzada (sección 9) se ejecuta con la guía de [REVISION_CRUZADA.md](REVISION_CRUZADA.md).

## 5. Pruebas automáticas

### 5.1 Resultado

`npm test` ejecutó 93 pruebas: **93 aprobadas, 0 fallidas, 0 omitidas, en unos 8 segundos** (2 de diciembre de 2026). La salida completa está en `docs/evidencias/npm_test_salida.txt`.

Desde el informe de avance (27 pruebas) se agregaron 66: 12 de HU-14, 15 de HU-15, 3 de boletas, 4 de integridad de la base en pagos, 5 de paginación y, el 2 de diciembre, 27 de las mejoras M-01 a M-04 (12 de visitas y 15 de catálogo y pedidos).

### 5.2 Qué cubre cada archivo

| Archivo (`server/tests`) | Pruebas | Qué cubre |
| --- | :---: | --- |
| `auth.test.js` | 7 | Inicio y cierre de sesión, cookie `httpOnly`, mensaje único ante credenciales inválidas, validación (400), rutas protegidas por sesión y rol, bloqueo tras 5 intentos fallidos y rechazo de un `Origin` ajeno. |
| `clientes.test.js` | 7 | Registro con RUT normalizado y validado, RUT duplicado (409), ficha y cambio de estado con registro de quién y cuándo, identificadores inválidos, inyección SQL en el RUT y catálogo de planes. |
| `visitas.test.js` | 11 | Disponibilidad y solicitud de visitas, límites de horario y capacidad, pendientes y confirmación con técnico, cruce de horarios, calendario por rol, portal del cliente y resumen del administrador. |
| `pagos.test.js` | 34 | Generación de boletas, pago por transferencia con comprobante, revisión del administrador (aprobar, rechazar, anular, fraude), efectivo con recibo y reglas de integridad de la base. |
| `paginacion.test.js` | 5 | Metadatos y desplazamiento de la paginación, tamaño de página (20 por defecto, hasta 100) y rechazo de parámetros inválidos. |
| `pedidos.test.js` | 15 | Mejoras M-03 y M-04: catálogo y promociones, pedidos del cliente (total con promoción, copia del precio, límite de 5 solicitados, cancelación), gestión del administrador de Solicitado a Entregado con auditoría, resumen y reglas de la base de datos. |
| `visitas_cierre.test.js` | 12 | Mejoras M-01 y M-02: el técnico registra la visita realizada con nota (solo la asignada y solo si ya comenzó), el cliente y el administrador cancelan, estados finales, 404 y 400, y reglas de la base de datos. |
| `utilidades.test.js` | 2 | Funciones puras: dígito verificador del RUT y hash de claves. |
| **Total** | **93** |  |

Un ejemplo de cómo se escribe una prueba: «HU-09: impide asignar un técnico con otra visita confirmada en ese horario» busca la solicitud pendiente de las 10:00, intenta confirmarla con un técnico que ya atiende a esa hora y exige un 409 con el mensaje «El técnico ya tiene una visita en ese horario»; luego la confirma con el otro técnico y exige un 200. El nombre de la prueba lleva el código de la historia, de modo que cada criterio de aceptación se puede seguir hasta su verificación.

### 5.3 Listado completo

La columna «Cubre» indica la historia, el requisito o el tipo de prueba. «Transversal» agrupa pruebas que no pertenecen a una sola historia.

**`auth.test.js` (7)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | login correcto entrega cookie httpOnly y /me devuelve el usuario | HU-01 |
| 2 | login incorrecto no revela si el correo existe | HU-01 |
| 3 | datos inválidos devuelven 400 con detalle | HU-01 |
| 4 | rutas protegidas exigen sesión y respetan el rol | HU-01 |
| 5 | logout elimina la sesión | HU-01 |
| 6 | 5 intentos fallidos bloquean la cuenta temporalmente | HU-01 |
| 7 | un Origin ajeno es rechazado en métodos que modifican datos | HU-01 |

**`clientes.test.js` (7)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | HU-03: registra un cliente y normaliza el RUT | HU-03 |
| 2 | HU-03: rechaza RUT con dígito verificador incorrecto | HU-03 |
| 3 | HU-03: rechaza RUT duplicado con 409 | HU-03 |
| 4 | HU-04: ficha del cliente y cambio de estado con registro de quién y cuándo | HU-04 |
| 5 | HU-04: identificador inválido o inexistente | HU-04 |
| 6 | Una inyección SQL en el RUT no pasa la validación | Transversal |
| 7 | GET /planes exige sesión y lista los planes activos | Transversal |

**`visitas.test.js` (11)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | HU-07: el cliente ve franjas disponibles y solicita una visita (queda Pendiente con código) | HU-07 |
| 2 | HU-07: no permite dos visitas del mismo cliente en el mismo horario | HU-07 |
| 3 | HU-07: un horario sin técnicos libres deja de ofrecerse y no se puede reservar | HU-07 |
| 4 | HU-07: rechaza horarios pasados, domingos y datos inválidos | HU-07 |
| 5 | Solo el cliente solicita; solo el administrador confirma | Transversal |
| 6 | HU-09: el administrador ve pendientes y confirma con un técnico (estado Confirmada) | HU-09 |
| 7 | HU-09: impide asignar un técnico con otra visita confirmada en ese horario | HU-09 |
| 8 | HU-08: calendario del administrador (todo) y del técnico (solo lo suyo) | HU-08 |
| 9 | GET /tecnicos lista técnicos activos solo al administrador | Transversal |
| 10 | HU-12 y HU-13: portal con plan, estado, boleta con alerta y próxima visita | HU-12, HU-13 |
| 11 | Resumen del administrador | Transversal |

**`pagos.test.js` (34)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | Boletas: se generan una por cliente activo con plan, con vencimiento el día 10 | Boletas (H2) |
| 2 | Boletas: generar el mismo periodo dos veces no duplica | Boletas (H2) |
| 3 | Boletas: no se generan más allá del mes siguiente y solo el administrador puede hacerlo | Boletas (H2) |
| 4 | Portal: la boleta muestra su código para la glosa y el estado del pago | HU-14 |
| 5 | Instrucciones: solo el cliente ve los datos de la cuenta | HU-14 |
| 6 | Comprobante: acepta JPG, PNG y PDF, y rechaza otros tipos o contenido que no corresponde | HU-14 |
| 7 | Comprobante: más de 5 MB se rechaza con 413 | HU-14 |
| 8 | Comprobante: exige sesión | HU-14 |
| 9 | Transferencia: el monto debe ser exacto | HU-14 |
| 10 | Transferencia: no se puede pagar la boleta de otro cliente | HU-14 |
| 11 | Transferencia: la fecha no puede ser futura ni muy antigua | HU-14 |
| 12 | Transferencia: queda en revisión, la boleta sigue pendiente y el cliente ve el estado | HU-14 |
| 13 | Transferencia: el mismo número de operación, el mismo comprobante o la misma boleta no se reutilizan | HU-14 |
| 14 | Transferencia: un comprobante subido por otra persona no se puede usar | HU-14 |
| 15 | Transferencia: una sola transferencia puede pagar varias boletas | HU-14 |
| 16 | Revisión: solo el administrador lista y resuelve pagos | HU-15 |
| 17 | Revisión: aprobar marca las boletas como pagadas y queda registrado quién lo hizo | HU-15 |
| 18 | Revisión: rechazar exige motivo, deja la boleta por cobrar y permite reintentar hasta 3 veces | HU-15 |
| 19 | Revisión: una transferencia por dos boletas, aprobada, deja ambas pagadas | HU-15 |
| 20 | Efectivo: lo registra el administrador o un técnico; el cliente no puede | HU-15 |
| 21 | Efectivo recibido por un técnico queda por rendir hasta que el administrador lo confirma | HU-15 |
| 22 | Efectivo recibido por el administrador queda aprobado de inmediato | HU-15 |
| 23 | Efectivo: el folio del recibo no se repite y el monto debe ser exacto | HU-15 |
| 24 | Boletas por cliente: administrador y técnico pueden consultarlas para registrar un cobro | HU-15 |
| 25 | Anular: un pago aprobado se anula con motivo y la boleta vuelve a quedar por cobrar | HU-15 |
| 26 | Fraude: se marca con motivo, se corta el servicio y se recomienda enviar un técnico | HU-15 |
| 27 | Fraude: no aplica a pagos en efectivo | HU-15 |
| 28 | Aprobar el pago de un cliente cortado sin deuda sugiere reactivar el servicio | HU-15 |
| 29 | Comprobante: lo ve el administrador y el cliente dueño, nadie más | HU-15 |
| 30 | Resumen: el administrador ve cuántos pagos faltan por validar | HU-15 |
| 31 | BD: las transiciones de estado inválidas se rechazan | Integridad BD |
| 32 | BD: rechazar, anular o marcar fraude sin motivo falla | Integridad BD |
| 33 | BD: una boleta no puede tener dos pagos vigentes | Integridad BD |
| 34 | BD: una transferencia sin comprobante o un efectivo sin folio no se pueden guardar | Integridad BD |

**`paginacion.test.js` (5)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | RNF-11: metadatos y desplazamiento de la paginación | RNF-11 |
| 2 | RNF-11: el listado de clientes se entrega por páginas de 20 | RNF-11 |
| 3 | RNF-11: el tamaño de página se puede ajustar hasta 100 | RNF-11 |
| 4 | RNF-11: rechaza parámetros de página inválidos con 400 | RNF-11 |
| 5 | RNF-11: el listado de pagos también entrega metadatos de paginación | RNF-11 |

**`pedidos.test.js` (15)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | Catálogo: el administrador crea productos y el cliente solo ve los activos con su precio final | M-03 |
| 2 | Catálogo: solo el administrador modifica; el técnico no ve el catálogo | M-03 |
| 3 | Catálogo: rechaza promociones inválidas, precios inválidos y nombres repetidos | M-03 |
| 4 | Catálogo: se edita el precio, se quita la promoción y se desactiva un producto | M-03 |
| 5 | Pedido: el cliente pide productos; queda Solicitado con código, dirección de entrega y total con promoción | M-04 |
| 6 | Pedido: el precio y el nombre quedan copiados; cambiar el catálogo después no altera el pedido | M-04 |
| 7 | Pedido: rechaza pedidos vacíos, productos repetidos, cantidades fuera de rango y productos inexistentes o inactivos | M-04 |
| 8 | Pedido: solo el cliente pide, y cada cliente ve únicamente los suyos | M-04 |
| 9 | Pedido: un cliente no puede tener más de 5 pedidos esperando respuesta | M-04 |
| 10 | Pedido: el cliente cancela mientras está Solicitado; confirmado ya no, y no puede cancelar el de otro | M-04 |
| 11 | Administrador: lista los pedidos paginados con filtro por estado; los demás roles no pueden | M-04 |
| 12 | Administrador: atiende un pedido de Solicitado a Entregado y cada paso queda con su fecha y su auditoría | M-04 |
| 13 | Administrador: no puede saltarse pasos, cancelar exige motivo y los estados inválidos se rechazan | M-04 |
| 14 | Resumen: el administrador ve los pedidos nuevos y los que están en curso | M-04, HU-20 (parcial) |
| 15 | BD: las transiciones inválidas, las cantidades fuera de rango y las promociones inválidas se rechazan | Integridad BD |

**`visitas_cierre.test.js` (12)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | M-01: el técnico asignado registra una visita ya iniciada como realizada, con su nota | M-01 |
| 2 | M-01: la nota es obligatoria y debe tener al menos 5 caracteres | M-01 |
| 3 | M-01: no se puede registrar una visita que aún no comienza | M-01 |
| 4 | M-01: solo el técnico asignado puede registrarla; otro técnico, el cliente y el administrador no | M-01 |
| 5 | M-01: una visita realizada o cancelada no se puede registrar de nuevo | M-01 |
| 6 | M-02: el cliente cancela su visita: deja de aparecer en su lista y libera el horario | M-02 |
| 7 | M-02: el cliente cancela también una solicitud pendiente | M-02 |
| 8 | M-02: el cliente no puede cancelar la visita de otro cliente ni una que ya comenzó | M-02 |
| 9 | M-02: el administrador cancela una visita vigente; el técnico no puede cancelar | M-02 |
| 10 | M-02: una visita cancelada o realizada no se puede cancelar | M-02 |
| 11 | M-02: cancelar una visita que no existe devuelve 404 y un identificador inválido, 400 | M-02 |
| 12 | BD: las transiciones inválidas de una visita y una nota demasiado corta se rechazan | Integridad BD |

**`utilidades.test.js` (2)**

| N.º | Prueba | Cubre |
| :---: | --- | --- |
| 1 | RUT: dígito verificador válido e inválido | Unitaria |
| 2 | Claves: hash distinto cada vez y verificación correcta | Unitaria |

## 6. Trazabilidad

Cada historia implementada se vincula con su requisito, sus pruebas automáticas y sus casos de la revisión cruzada. Los números de prueba son los de la sección 5.3.

| Historia | Requisito | Pruebas automáticas | Casos de la revisión cruzada |
| --- | --- | --- | --- |
| HU-01 | RF-01, RF-02 | `auth.test.js` 1 a 7 | QA-01 a 05 |
| HU-03 | RF-04 | `clientes.test.js` 1 a 3 | QA-06, 07 |
| HU-04 | RF-05, RF-06 | `clientes.test.js` 4 y 5 | QA-08 |
| HU-07 | RF-09 | `visitas.test.js` 1 a 4 | QA-09, 10 |
| HU-08 | RF-10 | `visitas.test.js` 8 | QA-11, 12 |
| HU-09 | RF-11 | `visitas.test.js` 6 y 7 | QA-13, 14 |
| HU-12 y HU-13 | RF-14, RF-15 | `visitas.test.js` 10 (una sola prueba para ambas) | QA-15 (HU-12), QA-16 (HU-13) |
| Boletas (hallazgo H2) | H2 | `pagos.test.js` 1 a 3 | QA-19 |
| HU-14 | RF-16 | `pagos.test.js` 4 a 15 | QA-19 a 21 |
| HU-15 | RF-17 | `pagos.test.js` 16 a 30 | QA-20 a 22 |
| M-01 Cierre de visita por el técnico | Mejora posterior a las historias | `visitas_cierre.test.js` 1 a 5 y 12 | Navegador (sección 12.1) |
| M-02 Cancelación de visita | Mejora posterior | `visitas_cierre.test.js` 6 a 11 | Navegador (sección 12.1) |
| M-03 Catálogo y promociones | Mejora posterior | `pedidos.test.js` 1 a 4 | Navegador (sección 12.1) |
| M-04 Pedidos | Mejora posterior | `pedidos.test.js` 5 a 15 | Navegador (sección 12.1) |

Otras 16 pruebas no pertenecen a una historia: 5 de paginación (RNF-11, `paginacion.test.js` 1 a 5), 4 de integridad de la base en pagos (`pagos.test.js` 31 a 34), 5 transversales (`clientes.test.js` 6 y 7 y `visitas.test.js` 5, 9 y 11) y 2 unitarias (`utilidades.test.js` 1 y 2). QA-17 (ancho de 360 px) y QA-18 (`npm test`) son casos generales. QA-20 y QA-21 ejercitan además las acciones del administrador de HU-15.

La historia HU-21 (despliegue y aceptación con CONEXSUR) está en parte: el despliegue con HTTPS se probó con un certificado autofirmado (más una demostración por túnel de Cloudflare, sin desplegar) y la aceptación no se hizo (sección 12).

## 7. Restricciones de la base de datos

El script `docs/verificacion/restricciones_bd.sql` intenta violar 16 reglas de negocio directamente con SQL, dentro de una transacción que se revierte al final. Cada intento debe terminar en un error de la base. Un control positivo comprueba que, tras rechazar un pago con motivo, la boleta queda libre y el número de operación puede reenviarse.

Ejecución del 1 de diciembre de 2026 sobre una base vacía con las migraciones 001, 002 y 003 (la 004 no cambia estas reglas), en PostgreSQL 16.15: **las 16 pruebas terminaron con el rechazo esperado** y la transacción se revirtió sin dejar datos. La salida está en `docs/verificacion/restricciones_bd_salida.txt`. Ese mismo día se repitió el procedimiento de la sección 4.3 sobre una base nueva y dio los mismos 16 errores, con los mismos mensajes.

| N.º | Regla de negocio | Mecanismo en la base de datos | Resultado |
| :---: | --- | --- | :---: |
| 1 | Un técnico no puede tener dos visitas confirmadas que se crucen. | Restricción de exclusión `visitas_sin_cruce` | Rechazada |
| 2 | Una visita confirmada exige técnico asignado. | CHECK `visitas_check1` | Rechazada |
| 3 | El RUT debe tener un formato válido. | CHECK `clientes_rut_check` | Rechazada |
| 4 | El RUT no puede repetirse. | UNIQUE `clientes_rut_key` | Rechazada |
| 5 | El monto de una boleta debe ser positivo. | CHECK `boletas_monto_clp_check` | Rechazada |
| 6 | Una transferencia exige comprobante, banco, N.º de operación y fecha. | CHECK `pagos_datos_transferencia` | Rechazada |
| 7 | Un pago en efectivo exige folio de recibo. | CHECK `pagos_datos_efectivo` | Rechazada |
| 8 | Solo el efectivo puede quedar Por rendir. | CHECK `pagos_por_rendir_solo_efectivo` | Rechazada |
| 9 | Rechazar, anular o marcar fraude exige motivo. | CHECK `pagos_motivo_obligatorio` | Rechazada |
| 10 | Un comprobante pesa 5 MB como máximo. | CHECK `comprobantes_tamano_bytes_check` | Rechazada |
| 11 | Un comprobante es JPG, PNG o PDF. | CHECK `comprobantes_tipo_check` | Rechazada |
| 12 | El mismo banco y N.º de operación no se reutilizan. | Índice único parcial `uq_pagos_operacion` | Rechazada |
| 13 | El mismo comprobante (hash SHA-256) no se reutiliza. | Índice único parcial `uq_pagos_comprobante` | Rechazada |
| 14 | Una boleta tiene un solo pago vigente. | Índice único parcial `uq_boleta_pago_vigente` | Rechazada |
| 15 | Las transiciones de estado del pago son las permitidas (por ejemplo, Aprobado no vuelve a En revisión). | Disparador `fn_validar_transicion_pago` | Rechazada |
| 16 | El folio de un recibo en efectivo no se repite. | Índice único parcial `uq_pagos_folio_recibo` | Rechazada |

Las pruebas 1 a 5 cubren la agenda, los clientes y las boletas; las 6 a 16, los pagos. Los detalles de cada restricción están en [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md).

## 8. Concurrencia

El script `server/tests/verificacion/concurrencia.js` lanza solicitudes simultáneas contra la API real y comprueba que la base deje pasar solo una. No forma parte de `npm test`: borra la base de pruebas y se ejecuta aparte (sección 4.2). Cada experimento verifica además el estado final en la base.

| Experimento | Mecanismo que lo resuelve | Esperado | Obtenido (3 de 3 ejecuciones) |
| --- | --- | :---: | :---: |
| 1. Seis clientes reservan a la vez la última franja de un técnico | Bloqueo consultivo (`pg_advisory_xact_lock`) dentro de la transacción y control de capacidad | 1 × 201 y 5 × 409 | 1 × 201 y 5 × 409 |
| 2. Dos confirmaciones simultáneas con el mismo técnico y horario | Restricción de exclusión `visitas_sin_cruce` (error 23P01 convertido en 409) | 1 × 200 y 1 × 409 | 1 × 200 y 1 × 409 |
| 3. Dos transferencias simultáneas por la misma boleta | Índice único parcial `uq_boleta_pago_vigente` | 1 × 201 y 1 × 409 | 1 × 201 y 1 × 409 |
| 4. Dos aprobaciones simultáneas del mismo pago | Bloqueo de la fila del pago (`FOR UPDATE`) y validación del estado | 1 × 200 y 1 × 409 | 1 × 200 y 1 × 409 |

Comprobación del estado final: una sola visita en la franja; una sola visita confirmada del técnico; un solo pago vigente en la boleta; una sola aprobación registrada en la auditoría y la boleta pagada.

**Controles sobre el experimento 1.** Se hicieron para comprobar que el experimento realmente detecta el problema que dice detectar:

- *Control positivo.* Con una pausa artificial de 50 ms dentro de la transacción, que ensancha la ventana de la carrera, el código del proyecto dio el mismo resultado (1 × 201 y 5 × 409).
- *Control negativo.* Con la misma pausa y **sin** la línea del bloqueo consultivo, las seis reservas se aceptaron (6 × 201) en las dos repeticiones. El bloqueo es necesario y el experimento detecta su ausencia.
- Los experimentos 2 a 4 no tienen control negativo: no se probó qué ocurre sin el mecanismo que los resuelve.
- Los controles se hicieron modificando temporalmente `server/src/modulos/visitas/visitas.servicio.js`; el archivo se restauró y `git status` confirmó que no quedaron cambios. El repositorio no incluye un script para repetirlos. Para repetir el control negativo hay que quitar a mano la línea `pg_advisory_xact_lock` de ese archivo y agregar una espera de 50 ms dentro de la transacción de `solicitar`, y restaurar el archivo después.

La salida de las 3 ejecuciones y de los controles está en `docs/verificacion/concurrencia_salida.txt`.

## 9. Revisión cruzada (22 casos)

La planilla de la revisión cruzada tiene 22 casos: los 18 del informe de avance (con QA-16 y QA-18 actualizados al estado de noviembre) y 4 nuevos de pagos (QA-19 a QA-22). El detalle de pasos, el resultado esperado y el registro de defectos está en [REVISION_CRUZADA.md](REVISION_CRUZADA.md) y en `docs/evidencias/Planilla_Pruebas_y_Defectos_CONEXSUR.xlsx`.

**Quién y cómo.** Los 22 casos los ejecutó **Claude (asistente de IA) el 1 de diciembre de 2026**, con un navegador automatizado (Playwright, Chrome) sobre el sistema real y consultas a PostgreSQL para comprobar el resultado de cada caso. No los ejecutó ninguno de los integrantes del equipo (declarado en el Anexo A del informe). La ejecución manual por Renato y Tomás sigue siendo recomendable y puede registrarse aparte.

**Rondas.** Ronda 1: 21 casos aprobados y 1 fallido (QA-20, defecto D-01). Ronda 2: se corrigió el defecto, se repitió QA-20 y se aprobó. Resultado final: 22 de 22.

| Caso | Historia | Qué se hace | Resultado esperado | Resultado |
| --- | --- | --- | --- | --- |
| QA-01 | HU-01 | Iniciar sesión como administrador con la clave de demostración. | Se abre el panel con el Resumen. | Aprobado |
| QA-02 | HU-01 | Clave incorrecta con un correo existente y con uno inexistente. | El mismo mensaje en ambos casos. | Aprobado |
| QA-03 | HU-01 | Cinco claves incorrectas seguidas con un técnico. | Cuenta bloqueada 15 minutos, incluso con la clave correcta. | Aprobado |
| QA-04 | HU-01 | Con sesión de cliente, abrir /admin. | El sistema lleva al portal del cliente. | Aprobado |
| QA-05 | HU-01 | Sin sesión, abrir /admin. | El sistema lleva al inicio de sesión. | Aprobado |
| QA-06 | HU-03 | Registrar un cliente con RUT de dígito verificador incorrecto. | Error de validación; el cliente no se crea. | Aprobado |
| QA-07 | HU-03 | Registrar un cliente y repetir el registro con el mismo RUT. | La primera vez aparece en el listado; la segunda se rechaza. | Aprobado |
| QA-08 | HU-04 | Abrir la ficha, cortar y reactivar el servicio. | La ficha muestra plan, visitas y pagos; el estado cambia y se ve quién y cuándo. | Aprobado |
| QA-09 | HU-07 | Solicitar una visita desde el portal del cliente. | «Solicitud enviada» con código VT; queda pendiente. | Aprobado |
| QA-10 | HU-07 | Revisar los días y las horas que se ofrecen. | Solo lunes a sábado, 09:00 a 12:00 y 14:00 a 17:00, sin horas pasadas ni ocupadas. | Aprobado |
| QA-11 | HU-08 | Abrir el calendario técnico y navegar por semanas. | Visitas por día y hora, diferenciadas por tipo; agenda por día en teléfono. | Aprobado |
| QA-12 | HU-08 | Abrir Mi agenda como técnico. | Solo se ven las visitas asignadas a ese técnico. | Aprobado |
| QA-13 | HU-09 | Asignar técnico y confirmar la solicitud de QA-09. | Visita confirmada con el técnico y en su agenda. | Aprobado |
| QA-14 | HU-09 | Confirmar una franja en la que el técnico ya tiene una visita. | Rechazo con «El técnico ya tiene una visita en ese horario»; sigue pendiente. | Aprobado |
| QA-15 | HU-12 | Abrir el Inicio del portal. | Plan, velocidad y estado; con servicio cortado, el aviso correspondiente. | Aprobado |
| QA-16 | HU-13 | Abrir Pagos en el portal. | Boletas con vencimiento y alerta, historial de pagos y opciones para pagar. | Aprobado |
| QA-17 | General | Recorrer el portal con 360 px de ancho. | Sin desplazamiento horizontal. | Aprobado |
| QA-18 | General | Ejecutar `npm test` en la carpeta server. | 93 pruebas aprobadas y 0 fallidas. | Aprobado |
| QA-19 | HU-14 | Generar las boletas del mes y pagar una por transferencia con comprobante. | El pago queda En revisión y la boleta sigue pendiente. | Aprobado |
| QA-20 | HU-14 | Rechazar el pago con motivo, tres veces en la misma boleta. | Cada rechazo exige motivo; al tercero el cliente ve que debe contactar a CONEXSUR. | Fallido en ronda 1 (D-01); aprobado en ronda 2 |
| QA-21 | HU-14 | Aprobar un comprobante y marcar otro pago como fraude. | Aprobado deja la boleta pagada; el fraude corta el servicio y la ficha lo muestra. | Aprobado |
| QA-22 | HU-15 | Registrar un cobro en efectivo como técnico y confirmarlo como administrador. | Por rendir y, al confirmar, Aprobado con la boleta pagada. | Aprobado |

Se probó con Chrome y la vista móvil se simuló en ese navegador (QA-17, 360 px). No se probó en otros navegadores ni en dispositivos reales.

## 10. Defectos

| ID | Caso | Descripción | Severidad | Estado |
| --- | --- | --- | --- | --- |
| D-01 | QA-20 | Tras el tercer rechazo de una boleta, el portal seguía ofreciendo pagarla y el aviso «Contacta a CONEXSUR» aparecía solo al enviar un cuarto comprobante, cuando el servidor ya lo rechazaba. | Media | Corregido y verificado en la ronda 2 |

**Corrección.** La consulta del portal ahora indica si la boleta alcanzó el máximo de rechazos (3). La pantalla Pagos (`client/src/paginas/portal/Pagos.jsx`) deshabilita la selección de esa boleta y muestra el aviso junto a ella. Una aserción nueva en la prueba de rechazos (`pagos.test.js`, prueba 18) verifica el dato que entrega el servidor. La parte de pantalla se verificó en la ronda 2 de la revisión cruzada, no con una prueba automática.

El registro de defectos está en la planilla y no en tarjetas de Jira.

## 11. Calidad del código, seguridad estática y carga

### 11.1 Calidad del código y dependencias

Comprobaciones del 2 de diciembre de 2026. Salida en `docs/evidencias/calidad_salida.txt`. El 1 de diciembre `npm audit` había marcado `cross-spawn` (servidor y cliente) y `react-router` (cliente); se actualizaron a las versiones corregidas y se repitieron las 66 pruebas, ESLint, Prettier y la compilación.

| Comprobación | Servidor | Cliente |
| --- | --- | --- |
| ESLint (`npm run lint`) | Sin errores | Sin errores |
| Prettier (`npm run format:check`) | Sin diferencias | Sin diferencias |
| Compilación de producción (`npm run build`) | No aplica | Correcta |
| Vulnerabilidades conocidas (`npm audit`) | 0 | 0 |

ESLint y Prettier cubren estilo y errores comunes; el análisis de seguridad es aparte (sección 11.2).

### 11.2 Análisis estático de seguridad

Se ejecutó `eslint-plugin-security` 4.2.1 (configuración `recommended`) sobre `server/src` y `client/src` el 2 de diciembre de 2026. Resultado: 0 errores y 24 advertencias (servidor 14, cliente 10), todas de la regla `detect-object-injection` salvo una de `detect-non-literal-fs-filename`. Se revisó cada advertencia para saber si la clave del objeto o la ruta del archivo podía venir de un usuario: en ningún caso es así (son constantes, claves validadas antes de usarse, índices numéricos, estado interno de la pantalla o nombres de archivos del propio repositorio). Resultado de la revisión: 0 vulnerabilidades confirmadas y ningún cambio de código.

Es un análisis basado en reglas de lint: no ejecuta la aplicación, no revisa la configuración de Nginx ni HTTPS y **no reemplaza una prueba de penetración**. Archivos: `docs/verificacion/seguridad_estatica.md` (revisión de cada advertencia), `analisis_seguridad_salida.txt`, `analisis_seguridad.sh` y `eslint.seguridad.config.mjs`. La herramienta no es dependencia del proyecto.

### 11.3 Prueba de carga local

Se usó `autocannon` contra la API en ejecución, con una sesión de administrador, 50 conexiones simultáneas durante 10 segundos por endpoint (el RNF-07 habla de 50 usuarios) y solo lecturas. Cada conexión repite solicitudes sin pausa, por lo que la carga es mayor que la de 50 personas usando la aplicación. Todas las respuestas fueron 2xx.

| Endpoint | Mediana | Percentil 99 | Máximo | Solicitudes por segundo (promedio) |
| --- | ---: | ---: | ---: | ---: |
| `GET /api/salud` | 7 ms | 28 ms | 95 ms | unas 5.500 |
| `GET /api/resumen` | 41 ms | 62 ms | 82 ms | unas 1.200 |
| `GET /api/clientes?limite=20` | 24 ms | 50 ms | 73 ms | unas 1.900 |
| `GET /api/planes` | 13 ms | 30 ms | 64 ms | unas 3.300 |
| `GET /api/pagos` | 52 ms | 83 ms | 93 ms | unas 900 |
| `GET /api/boletas?clienteId=…` | 17 ms | 37 ms | 57 ms | unas 2.700 |
| `GET /api/visitas?desde&hasta` | 27 ms | 51 ms | 65 ms | unas 1.700 |

**Límites.** La API, la base de datos y el generador de carga corrieron en la misma máquina (2 núcleos), con los datos de demostración (8 clientes, 11 visitas, 3 pagos y 31 boletas); con más datos los tiempos serían mayores. No se probaron escrituras (reservas, pagos) ni el servidor real. Los números son una referencia local, no una garantía de producción. Archivos: `docs/verificacion/carga.sh` y `carga_salida.txt`.

### 11.4 Prueba de humo del cliente web

`docs/verificacion/humo_pantallas.py` controla Chrome con Playwright: inicia sesión con los tres roles de demostración, abre 10 pantallas (administrador: resumen, clientes, calendario, pagos y ficha de un cliente; técnico: agenda; cliente: portal, visitas, nueva visita y pagos), comprueba que cada una cargue, que no haya errores de consola de la aplicación ni respuestas HTTP de error inesperadas, que las redirecciones de acceso sean correctas (cliente hacia `/admin` vuelve al portal; sin sesión va a `/login`) y que el favicon responda. Resultado del 2 de diciembre: 22 de 22 comprobaciones (`humo_pantallas_salida.txt`).

No son pruebas unitarias ni de componentes, no forman parte de `npm test` y se ejecutó solo en Chrome (la vista móvil de 390 px es simulada). Deja registros de auditoría por cada inicio de sesión, pero no crea ni modifica clientes, visitas ni pagos.

## 12. Requisitos no funcionales: estado de la verificación

«Verificado» significa que hay una prueba, una revisión o una salida guardada que lo respalda. «Parcial» y «No verificado» indican lo que falta; no se completan con supuestos.

| RNF | Requisito | Cómo se verificó | Estado |
| --- | --- | --- | --- |
| RNF-01 | Claves con hash (argon2 o bcrypt) | Se usa scrypt con sal única de 16 bytes (decisión AD-3, desviación declarada). Prueba de hash distinto por clave. | Verificado, con desviación declarada |
| RNF-02 | Cookies seguras y HTTPS en producción | La cookie lleva `httpOnly`, `SameSite=Strict` y `Secure` (este último solo en producción); la prueba de inicio de sesión comprueba `httpOnly`. HTTPS se probó con un certificado autofirmado; el 2 de diciembre también por un túnel de Cloudflare con certificado válido, pero en modo desarrollo (la cookie no llevaba `Secure`). | Parcial: HTTPS sin desplegar |
| RNF-03 | Entradas validadas, SQL parametrizado, OWASP | zod en toda entrada; pruebas con entradas inválidas y de inyección SQL. | Verificado por pruebas |
| RNF-04 | Credenciales y datos de la cuenta en variables de entorno | Revisión del repositorio (`.env` ignorado, solo `.env.example`) y una prueba de acceso a las instrucciones de pago. | Verificado |
| RNF-05 | Monto definido por el servidor; aprobación solo por el administrador | Pruebas de monto exacto, de roles y de validación del comprobante por firma y tamaño. | Verificado por pruebas |
| RNF-06 | Privacidad (Leyes 19.628 y 21.719) | Datos mínimos y acceso por rol, con pruebas de roles. No hubo revisión legal. | Parcial: sin revisión legal |
| RNF-07 | Rendimiento: 2 s con 50 usuarios | Consultas indexadas y paginación. Prueba de carga local con 50 conexiones simultáneas sobre 7 endpoints de lectura: percentil 99 de hasta 83 ms y máximo de 95 ms, todo 2xx (sección 11.3). Una sola máquina y datos de demostración; sin servidor real ni escrituras. | Parcial: sin servidor real ni volumen de datos |
| RNF-08 | Disponibilidad del 99 % y respaldo diario con restauración probada | Respaldo con retención de 7 y restauración probada el 18 de noviembre. La disponibilidad no se puede medir sin un servidor. | Parcial: respaldo verificado |
| RNF-09 | Diseño responsivo desde 360 px | QA-17 recorre el portal a 360 px sin desplazamiento horizontal. No hubo pruebas con usuarios. | Verificado en la revisión cruzada |
| RNF-10 | Contraste y estados que no dependen solo del color | Los estados muestran texto y color. No se usó una herramienta de contraste. | Parcial: revisión visual |
| RNF-11 | API sin estado, índices y paginación | Paginación con 5 pruebas; 32 índices. La prueba de carga usó solo los datos de demostración (sección 11.3). | Parcial: sin pruebas con volumen |
| RNF-12 | Compatibilidad con navegadores actuales, Android e iOS | La revisión cruzada se hizo solo con Chrome; la vista móvil se simuló en ese navegador. | No verificado en otros navegadores ni dispositivos |
| RNF-13 | Código por capas, ESLint, Prettier y migraciones | Capas, ESLint y Prettier sin errores, 4 migraciones. No hay revisión de pares de los cambios. | Verificado, sin revisión de pares |
| RNF-14 | Transacciones ACID y restricciones de la base | 16 verificaciones de restricciones y 4 experimentos de concurrencia (secciones 7 y 8). | Verificado |
| RNF-15 | Trazabilidad de cambios de estado | Tabla `auditoria` con 15 tipos de acción; quién y cuándo en el estado del cliente y en la revisión de pagos; pruebas. | Verificado por pruebas |
| RNF-16 | Tolerancia a la conectividad | Las pantallas muestran el error y un botón para reintentar. No se probó con red limitada. | Parcial: sin prueba con red limitada |

De los 16 requisitos no funcionales, 6 están verificados, 2 verificados con una reserva declarada, 7 parcialmente y 1 no verificado.

### 12.1 Mejoras M-01 a M-04 (2 de diciembre de 2026)

Después de cerrar las historias de usuario se agregaron cuatro mejoras: cierre de la visita por el técnico con una nota (M-01), cancelación de visitas (M-02), catálogo de productos con promociones (M-03) y pedidos que el administrador despacha (M-04). No están en el alcance de las historias del informe y **no pasaron por la revisión cruzada de los integrantes**; el código de estas mejoras lo escribió Claude (asistente de IA) a pedido de Renato y no tiene revisión de pares.

| Nivel | Resultado |
| --- | --- |
| Pruebas automáticas | 27 pruebas nuevas (`visitas_cierre.test.js` y `pedidos.test.js`); el conjunto completo pasa 93 de 93. |
| Reglas de la base | Migración 004: 4 disparadores y 24 restricciones nuevas; se prueban intentando violarlas con SQL (pruebas 12 de `visitas_cierre.test.js` y 15 de `pedidos.test.js`). |
| Navegador real | `funciones_nuevas_navegador.py`: 19 de 19 comprobaciones (pedido completo de cliente y administrador, catálogo con promoción rechazada, cancelación de visita, cierre de visita con nota, sin errores de consola). |

Una de las comprobaciones de navegador falló una vez por un selector que encontró dos elementos para la misma visita; no se pudo reproducir (los intentos siguientes dieron 1 elemento y 19 de 19 en tres ejecuciones seguidas) y no se identificó la causa.

Lo que **no** se verificó: la prueba de carga y el análisis estático de seguridad de las secciones 11.2 y 11.3 se ejecutaron antes de estas mejoras y no se repitieron; las mejoras no tienen casos QA manuales de los integrantes.

## 13. Limitaciones

Lo que estas pruebas **no** demuestran:

- Los 22 casos manuales los ejecutó la IA y no los integrantes; por eso las tarjetas de las 10 historias siguen en Pruebas (QA) y ninguna está en Terminado según la definición del equipo.
- No se hizo la prueba de aceptación con CONEXSUR (HU-21): ningún usuario real probó el sistema.
- El cliente web no tiene pruebas unitarias ni de componentes; se verificó con la compilación, ESLint, la revisión cruzada en el navegador y la prueba de humo (sección 11.4), que solo comprueba que las pantallas abran sin errores.
- La prueba de carga es local, con datos de demostración y solo lecturas (sección 11.3). No se hicieron pruebas de seguridad dinámica ni de penetración; el análisis estático de seguridad (sección 11.2) es un análisis de código basado en reglas.
- RNF-12 no se verificó; RNF-07, RNF-08 y RNF-16 solo en parte (sección 12).
- Las pruebas de HTTPS se hicieron con un certificado autofirmado en un entorno local. La demostración del 2 de diciembre por túnel de Cloudflare (certificado válido) corrió en modo desarrollo, desde un computador local y sin la cookie `Secure`; no es un despliegue ([demo_https_tunel.md](verificacion/demo_https_tunel.md)). La cookie de sesión lleva `Secure` solo en producción, por lo que en producción el sistema necesita HTTPS (ver [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md)).
- Los pagos son manuales: no se hicieron transferencias ni cobros reales. Las pruebas usan comprobantes de ejemplo.
- Los controles de la prueba de concurrencia se aplicaron una vez, sobre el experimento 1; no hay un script en el repositorio que los repita.

## 14. Evidencias

| Archivo | Contenido |
| --- | --- |
| `docs/evidencias/npm_test_salida.txt` | Salida completa de `npm test` (93 pruebas, 2 de diciembre). |
| `docs/evidencias/calidad_salida.txt` | Salida de ESLint, Prettier, compilación y `npm audit` en servidor y cliente. |
| `docs/evidencias/respaldo_prueba_restauracion.txt` | Prueba de respaldo y restauración del 18 de noviembre de 2026 (10 tablas con las mismas filas). |
| `docs/evidencias/Planilla_Pruebas_y_Defectos_CONEXSUR.xlsx` | Planilla de los 22 casos, rondas, defecto D-01 y resumen. |
| `docs/verificacion/restricciones_bd.sql` | Script de las 16 verificaciones de restricciones. |
| `docs/verificacion/restricciones_bd_salida.txt` | Salida del script (1 de diciembre de 2026). |
| `docs/verificacion/concurrencia_salida.txt` | Salida de los 4 experimentos (3 ejecuciones) y de los controles positivo y negativo. |
| `server/tests/verificacion/concurrencia.js` | Script de los experimentos de concurrencia. |
| `docs/verificacion/carga.sh`, `carga_salida.txt` | Script y salida de la prueba de carga local (2 de diciembre de 2026). |
| `docs/verificacion/seguridad_estatica.md` | Revisión de las 24 advertencias del análisis estático de seguridad. |
| `docs/verificacion/analisis_seguridad.sh`, `eslint.seguridad.config.mjs`, `analisis_seguridad_salida.txt` | Script, configuración y salida del análisis estático de seguridad. |
| `docs/verificacion/humo_pantallas.py`, `humo_pantallas_salida.txt` | Prueba de humo del cliente web (22 comprobaciones) y su salida. |
| `docs/evidencias/npm_test_salida_mac.txt` | Salida de `npm test` en el MacBook de la demostración (2 de diciembre de 2026, 66 de 66, antes de agregar las mejoras M-01 a M-04). |
| `docs/verificacion/demo_https_tunel.md`, `demo_conexsur.sh`, `client/vite.tunel.config.js`, `docs/evidencias/demo_https/` | Demostración por HTTPS con túnel de Cloudflare (2 de diciembre de 2026): procedimiento, script, 3 capturas y límites. |
| `docs/verificacion/funciones_nuevas_navegador.py`, `funciones_nuevas_navegador_salida.txt` | Comprobación en navegador real de las mejoras M-01 a M-04: 19 de 19 (2 de diciembre de 2026). Modifica datos: requiere la semilla con `--limpiar`. |
| `docs/capturas/18_*.png` a `26_*.png` | Capturas de la tienda, los pedidos, el catálogo, el resumen, la cancelación de visitas y el cierre de visita. |
| `docs/verificacion/ejemplos_api.json` | Peticiones y respuestas reales de la API usadas en [API.md](API.md). |
| `docs/verificacion/capturar_api.py` | Script que genera `ejemplos_api.json` contra la API en ejecución (borra los datos de la base de desarrollo). |
| `docs/video/demo_conexsur_v2.mp4` | Recorrido en video de las pantallas (4 min 51 s, sin audio). |
| `docs/capturas/` | Capturas de las pantallas del sistema. |
