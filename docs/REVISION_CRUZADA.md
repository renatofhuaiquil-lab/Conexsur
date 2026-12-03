# Planilla de la revisión cruzada

Cada integrante prueba lo que escribió el otro: **Tomás revisa el servidor y la base de datos, y Renato revisa las pantallas**.
Esta planilla es el Anexo B del informe (18 casos, HU-01 a HU-13) con dos casos actualizados al estado de noviembre (QA-16 y QA-18) y cuatro casos nuevos de pagos (QA-19 a QA-22).
Un caso se anota solo después de ejecutarlo. Los 22 casos de esta planilla los ejecutó Claude (asistente de IA) el 1 de diciembre de 2026 con un navegador automatizado (Playwright) sobre el sistema real y consultas a PostgreSQL para comprobar el resultado; no los ejecutó a mano ninguno de los integrantes. La ejecución manual por Tomás y Renato sigue siendo recomendable y puede registrarse aparte.

**Estado: 22 de 22 casos ejecutados. Ronda 1: 21 aprobados y 1 fallido (QA-20, defecto D-01 de severidad media). Ronda 2: QA-20 aprobado tras la corrección.** El detalle de cada caso y el registro de defectos están en `Planilla_Pruebas_y_Defectos_CONEXSUR.xlsx`.

## Preparación

1. En `server`: `npm run semilla -- --limpiar` (carga los datos de demostración).
2. API en `http://localhost:3000` y cliente en `http://localhost:5173` (usar `localhost`).
3. Usuarios: `admin@conexsur.cl`, `tecnico@conexsur.cl`, `tecnico2@conexsur.cl` y `cliente@conexsur.cl`. La clave de demostración es `Demo1234!` y solo existe en datos de prueba.

## Casos

| Caso | Historia | Pasos | Resultado esperado | Resultado | Quién | Fecha |
| --- | --- | --- | --- | --- | --- | --- |
| QA-01 | HU-01 | Iniciar sesión con `admin@conexsur.cl` y la clave de demostración. | Se abre el panel de administración con el Resumen. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-02 | HU-01 | Iniciar sesión con una clave incorrecta, primero con un correo existente y luego con uno inexistente. | Ambos casos muestran el mismo mensaje, sin revelar si el correo existe. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-03 | HU-01 | Con `tecnico2@conexsur.cl`, ingresar una clave incorrecta 5 veces seguidas. | La cuenta queda bloqueada por 15 minutos, incluso con la clave correcta. Para repetir la prueba, ejecutar de nuevo la semilla con `--limpiar`. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-04 | HU-01 | Con la sesión de cliente, escribir `/admin` en la barra de direcciones. | El sistema lleva al portal del cliente. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-05 | HU-01 | Cerrar sesión y abrir `/admin` directamente. | El sistema lleva a la pantalla de inicio de sesión. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-06 | HU-03 | Como administrador, abrir Clientes y Nuevo cliente. Ingresar el RUT 12.345.678-9 (dígito verificador incorrecto). | Se muestra el error de validación y el cliente no se crea. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-07 | HU-03 | Registrar un cliente con RUT 12.345.678-5 y un plan; luego repetir el registro con el mismo RUT. | La primera vez el cliente aparece en el listado. La segunda se rechaza por RUT duplicado. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-08 | HU-04 | Abrir la ficha de un cliente, pulsar Cortar servicio y confirmar; después pulsar Reactivar servicio. | La ficha muestra plan, visitas y pagos. El estado cambia y aparece «Último cambio» con la fecha y quién lo hizo. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-09 | HU-07 | Con `cliente@conexsur.cl`, pulsar Agendar visita, elegir tipo, día y hora, y pulsar Confirmar solicitud. | Se muestra «Solicitud enviada» con un código VT y la visita queda pendiente de confirmación. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-10 | HU-07 | Revisar los días y las horas que se ofrecen al agendar. | Solo hay horarios de lunes a sábado, de 09:00 a 12:00 y de 14:00 a 17:00, sin horarios pasados ni ocupados. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-11 | HU-08 | Como administrador, abrir Calendario técnico y usar Hoy y las flechas de semana. | Se ven las visitas de la semana por día y hora, diferenciadas por tipo. En un teléfono se muestra una agenda por día. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-12 | HU-08 | Iniciar sesión como `tecnico@conexsur.cl` y abrir Mi agenda. | Solo se ven las visitas asignadas a ese técnico. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-13 | HU-09 | Como administrador, abrir en el calendario la solicitud creada en QA-09, elegir un técnico y pulsar Confirmar visita. | La visita queda confirmada con el técnico asignado y aparece en su agenda. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-14 | HU-09 | Solicitar desde el portal una franja en la que un técnico ya tenga una visita confirmada y confirmarla con ese mismo técnico, mientras el horario no haya pasado. | El sistema rechaza el cruce con el aviso «El técnico ya tiene una visita en ese horario» y la visita sigue pendiente. Si el horario ya pasó, revisar la prueba automática de HU-09 sobre el cruce. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-15 | HU-12 | Con `cliente@conexsur.cl`, abrir el Inicio del portal. | Se ven el plan, la velocidad y el estado del servicio. Con el servicio cortado aparece el aviso «Tu servicio está cortado.» | Aprobado | Claude (IA) | 01-12-2026 |
| QA-16 | HU-13 | En el portal, abrir Pagos. *(Actualizado: el pago ya está implementado.)* | Se ven las boletas con su vencimiento (y una alerta si faltan 5 días o menos), el historial de pagos y las opciones para pagar por transferencia con comprobante. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-17 | General | Abrir el portal con un ancho de 360 px (modo teléfono del navegador) y recorrer Inicio, Agendar y Pagos. | Las pantallas se usan sin desplazamiento horizontal. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-18 | General | En la carpeta `server`, ejecutar `npm test`. *(Actualizado a las 66 pruebas actuales.)* | Se informan 66 pruebas aprobadas y 0 fallidas. | Aprobado | Claude (IA) | 01-12-2026 |

## Casos nuevos de pagos (HU-14 y HU-15)

| Caso | Historia | Pasos | Resultado esperado | Resultado | Quién | Fecha |
| --- | --- | --- | --- | --- | --- | --- |
| QA-19 | HU-14 | Como administrador, en Pagos, generar las boletas del mes. Con el cliente, pagar una boleta por transferencia subiendo un comprobante JPG o PNG. | El pago queda «En revisión» y la boleta muestra el pago pendiente de revisión. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-20 | HU-14 | Como administrador, rechazar ese pago con un motivo; repetir el envío y el rechazo hasta 3 veces en la misma boleta. | Cada rechazo exige un motivo. Al tercero el cliente ve que debe contactar a CONEXSUR. | Fallido en ronda 1 (D-01); aprobado en ronda 2 | Claude (IA) | 01-12-2026 |
| QA-21 | HU-14 | Enviar un comprobante, aprobarlo y luego marcar otro pago como fraude con su motivo. | El pago aprobado deja la boleta «pagada». Con el fraude el servicio del cliente queda cortado y la ficha lo muestra. | Aprobado | Claude (IA) | 01-12-2026 |
| QA-22 | HU-15 | Como técnico, registrar un cobro en efectivo con el folio del recibo; como administrador, confirmarlo. | El pago queda «Por rendir» y, al confirmarlo, «Aprobado» con la boleta pagada. | Aprobado | Claude (IA) | 01-12-2026 |

## Defectos encontrados

| ID | Caso | Descripción | Severidad | Estado |
| --- | --- | --- | --- | --- |
| D-01 | QA-20 | Tras el tercer rechazo de una boleta, el portal seguía ofreciendo pagarla y el aviso «Contacta a CONEXSUR» aparecía solo al enviar un cuarto comprobante. | Media | Corregido y verificado en la ronda 2 |

## Evidencia

Las capturas de pantalla tomadas durante la ejecución están en [evidencias/revision_cruzada](evidencias/revision_cruzada/). La columna *Observaciones* de la planilla `Planilla_Pruebas_y_Defectos_CONEXSUR.xlsx` (carpeta `evidencias`) registra, además, lo que se comprobó en la base de datos.

| Caso | Capturas |
| --- | --- |
| QA-01 a QA-04 | `QA-01.png`, `QA-02.png`, `QA-03.png`, `QA-04.png` |
| QA-05 | Sin captura: se comprobó la dirección a la que lleva `/admin` sin sesión (`/login`). |
| QA-06 a QA-10 | `QA-06.png`, `QA-07a.png` y `QA-07b.png`, `QA-08.png`, `QA-09.png`, `QA-10.png` |
| QA-11 | `QA-11.png` (escritorio) y `QA-11-movil.png` (teléfono) |
| QA-12 a QA-16 | `QA-12.png`, `QA-13a.png` y `QA-13b.png`, `QA-14.png`, `QA-15a.png` y `QA-15b.png`, `QA-16.png` |
| QA-17 | `QA-17-Inicio.png`, `QA-17-Visitas.png`, `QA-17-Agendar.png`, `QA-17-paso2.png` y `QA-17-Pagos.png` (ancho de 360 px) |
| QA-18 | Sin captura: la salida de `npm test` está en [evidencias/npm_test_salida.txt](evidencias/npm_test_salida.txt). |
| QA-19 | `QA-19a.png` y `QA-19b.png` |
| QA-20 | Ronda 1: `QA-20.png` (tras el tercer rechazo el portal sigue ofreciendo pagar la boleta: defecto D-01) y `QA-20-4to.png` (el cuarto envío lo bloquea el servidor con «Contacta a CONEXSUR»). Ronda 2: `QA-20-r2.png` (el portal muestra «Superó el máximo de intentos» y deshabilita la boleta). |
| QA-21 | `QA-21a.png`, `QA-21b.png` y `QA-21c.png` |
| QA-22 | `QA-22a.png`, `QA-22b.png` y `QA-22c.png` |

## Cierre

Una tarjeta pasa a **Terminado** cuando todos sus casos están aprobados. Los fallos se registran como tarjetas nuevas en el tablero (indicador 1.3).
