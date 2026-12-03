# Capturas de pantalla

Capturas del sistema en ejecución con los datos de demostración, tomadas el 1 de diciembre de 2026. Cubren las 11 pantallas del cliente web. Las de escritorio (administrador) tienen 1440 × 860 px, salvo la 08 (1440 × 1100 px, para mostrar las acciones del panel); las de teléfono (portal del cliente y agenda del técnico) tienen 390 × 844 px al doble de resolución.

| Archivo | Pantalla | Ruta | Rol | Historia |
| --- | --- | --- | --- | --- |
| `01_login.png` | Inicio de sesión (los botones de cuentas de demostración aparecen solo con `npm run dev`) | `/login` | Todos | HU-01 |
| `02_resumen.png` | Resumen: visitas de hoy, solicitudes por confirmar, clientes activos y por cobrar | `/admin` | Administrador | HU-20 (parcial) |
| `03_clientes.png` | Listado de clientes con plan y estado del servicio | `/admin/clientes` | Administrador | HU-03, HU-04 |
| `04_ficha_cliente.png` | Ficha del cliente: plan, visitas y pagos, con la acción de cortar el servicio y el cobro en efectivo | `/admin/clientes/:id` | Administrador | HU-04, HU-15 |
| `05_calendario.png` | Calendario técnico semanal con las solicitudes por confirmar | `/admin/calendario` | Administrador | HU-08 |
| `06_confirmar_visita.png` | Detalle de una solicitud: asignar técnico y confirmar | `/admin/calendario` (panel) | Administrador | HU-09 |
| `07_pagos_admin.png` | Pagos: pestañas por estado, lista y generación de boletas del mes | `/admin/pagos` | Administrador | HU-15, H2 |
| `08_detalle_pago.png` | Detalle de un pago por transferencia: datos para comparar con la cartola, comprobante y acciones | `/admin/pagos` (panel) | Administrador | HU-15 |
| `09_portal_inicio.png` | Inicio del portal: plan, estado del servicio, alerta de boleta y próxima visita | `/portal` | Cliente | HU-12, HU-13 |
| `10_portal_visitas.png` | Mis visitas | `/portal/visitas` | Cliente | HU-07 |
| `11_agendar_paso1.png` | Agendar visita, paso 1: tipo y motivo | `/portal/visitas/nueva` | Cliente | HU-07 |
| `12_agendar_paso2.png` | Agendar visita, paso 2: día y hora disponibles | `/portal/visitas/nueva` | Cliente | HU-07 |
| `13_portal_pagos.png` | Pagos del portal: boleta pendiente, opción de pago y boletas pagadas | `/portal/pagos` | Cliente | HU-13, HU-14 |
| `14_pagar_transferencia_cuenta.png` | Pagar por transferencia: monto exacto, datos de la cuenta y comentario con el código de la boleta | `/portal/pagos` (panel) | Cliente | HU-14 |
| `15_pagar_transferencia_formulario.png` | Pagar por transferencia: banco, número de operación, fecha y comprobante | `/portal/pagos` (panel) | Cliente | HU-14 |
| `16_portal_pagos_en_revision.png` | Pagos del portal con el comprobante enviado: pago En revisión y boleta pendiente | `/portal/pagos` | Cliente | HU-14 |
| `17_tecnico_agenda.png` | Mi agenda del técnico: solo sus visitas | `/tecnico` | Técnico | HU-08 |
| `18_portal_tienda.png` | Tienda: planes, servicios y equipos con promociones | `/portal/tienda` | Cliente | M-03, M-04 |
| `19_portal_tienda_pedido.png` | Tienda con un pedido armado y su total | `/portal/tienda` | Cliente | M-04 |
| `20_portal_mis_pedidos.png` | Mis pedidos: estado y mensaje de CONEXSUR | `/portal/pedidos` | Cliente | M-04 |
| `21_admin_pedido_detalle.png` | Detalle de un pedido con las acciones del administrador | `/admin/pedidos` (panel) | Administrador | M-04 |
| `22_admin_pedidos.png` | Pedidos por estado | `/admin/pedidos` | Administrador | M-04 |
| `23_admin_catalogo.png` | Catálogo de productos y promociones | `/admin/catalogo` | Administrador | M-03 |
| `24_admin_resumen.png` | Resumen con el indicador de pedidos | `/admin` | Administrador | M-04 |
| `25_portal_visitas_cancelar.png` | Mis visitas con cancelación y nota del técnico | `/portal/visitas` | Cliente | M-02, M-01 |
| `26_tecnico_cierre_visita.png` | Cierre de la visita con una nota | `/tecnico` | Técnico | M-01 |

Los datos son de demostración. Los datos bancarios que muestran las pantallas 14 y 15 son valores de ejemplo (`Banco de ejemplo`, cuenta `00000000`), y el comprobante de la pantalla 08 es una imagen de ejemplo rotulada como tal; no se hicieron transferencias reales.

## Cómo se generaron

Las capturas se generan con `docs/verificacion/capturar_pantallas.py`, que recorre el sistema con Playwright. Antes prepara unos pagos de ejemplo con la API y envía una transferencia desde la pantalla del portal, como lo haría un cliente. Las instrucciones y los requisitos están al inicio del script. El script borra y vuelve a crear los datos de la base de desarrollo (por la semilla).

Las capturas anteriores, de octubre, se reemplazaron: no incluían las pantallas de pagos y una de ellas mostraba el botón «Pagar con Mercado Pago», un modelo que ya no existe (ver [PAGOS.md](../PAGOS.md)).
