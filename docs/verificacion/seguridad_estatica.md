# Análisis estático de seguridad

**Fecha:** 2 de diciembre de 2026 · **Herramienta:** `eslint-plugin-security` 4.2.1 (configuración `recommended`) sobre ESLint 9 · **Alcance:** `server/src` (backend) y `client/src` (cliente web).

## Qué es y qué no es

Es un análisis estático basado en reglas de lint: busca patrones de código que suelen asociarse a fallas (inyección de objetos, `eval`, `child_process`, expresiones regulares inseguras, rutas de archivo no literales, comparaciones vulnerables a ataques de temporización, generación débil de números aleatorios, entre otros). **No es una prueba de penetración**, no ejecuta la aplicación ni prueba la configuración de Nginx, y no reemplaza una revisión por un tercero. La herramienta no es dependencia del proyecto; se instala en una carpeta temporal.

## Resultado

| Zona | Errores | Advertencias | Reglas distintas que dispararon |
|---|---|---|---|
| `server/src` | 0 | 14 | `detect-object-injection` (13), `detect-non-literal-fs-filename` (1) |
| `client/src` | 0 | 10 | `detect-object-injection` (10) |

Las demás reglas del conjunto `recommended` no encontraron nada: sin `eval`, sin `child_process`, sin `require` dinámico, sin expresiones regulares inseguras ni construidas desde datos de entrada, sin comparaciones sensibles a temporización y sin uso de `Math.random` para valores de seguridad.

La salida completa está en `analisis_seguridad_salida.txt`. Para reproducirla: `bash docs/verificacion/analisis_seguridad.sh` (los pasos de preparación están en `eslint.seguridad.config.mjs`).

## Revisión de cada advertencia

Las 24 advertencias son del mismo tipo: la regla `detect-object-injection` marca cualquier lectura de la forma `objeto[variable]`, sin saber de dónde viene la variable. Se revisó una por una si la clave puede ser controlada por un usuario.

| Archivo y línea | Qué hace | Conclusión |
|---|---|---|
| `middlewares/autenticar.js:9` | Lee `req.cookies[NOMBRE_COOKIE]`; la clave es una constante (`'sesion'`). | Falso positivo. |
| `middlewares/validar.js:7` | Lee `req[origen]`; `origen` lo fija el código de cada ruta (`'body'`, `'params'` o `'query'`), no la petición. | Falso positivo. |
| `modulos/pagos/pagos.servicio.js:75-76` | `FIRMAS[tipo]` se ejecuta después de comprobar que `tipo` pertenece a la lista `TIPOS_COMPROBANTE`; luego se indexa un arreglo con un contador numérico. | Seguro: la clave está validada antes de usarse. |
| `modulos/pagos/pagos.servicio.js:219` | `ACCIONES[accion]`; `accion` viene de un bucle fijo de rutas (`rechazar`, `anular`, `fraude`) o del literal `'aprobar'`, nunca del cuerpo de la petición. | Falso positivo. |
| `utilidades/rut.js:14` | Indexa el RUT por posición dentro de un `for` con contador numérico. | Falso positivo. |
| `db/migrar.js:17` | `readFile(path.join(carpeta, archivo))`; los nombres salen de listar la carpeta de migraciones del propio repositorio. | Falso positivo: no hay entrada externa. |
| `db/semilla.js` (7 líneas) | Script de datos de demostración; indexa arreglos y tablas internas con índices del propio script. No forma parte de la API ni se ejecuta en producción. | Falso positivo. |
| `componentes/DetallePago.jsx:146,147,165,166` | `MODOS[modo]`; `modo` es estado interno que solo toman los botones de la pantalla (`rechazar`, `anular`, `fraude`) y `null` (en ese caso el bloque no se dibuja). | Falso positivo. |
| `componentes/RutaProtegida.jsx:6` | Tabla fija de rol → ruta de inicio, indexada con el rol de la sesión (valor del servidor: `administrador`, `tecnico` o `cliente`). | Falso positivo; ver observación 1. |
| `componentes/ui.jsx:17,34` | `BOTON[variante]` y `TONOS[tono]`: la variante y el tono los escribe el programador en cada uso del componente. | Falso positivo. |
| `paginas/portal/NuevaVisita.jsx:146,251` | `TIPOS_VISITA[valor]`: el valor sale de recorrer las claves del mismo objeto o del estado del formulario; el resultado solo se muestra como texto (React escapa el contenido). | Falso positivo. |

**Resultado de la revisión:** 0 vulnerabilidades confirmadas, 24 advertencias descartadas con razón. No se modificó código por este análisis.

## Observaciones

1. `RutaProtegida.jsx:6` resuelve el rol contra un objeto literal. Si el servidor devolviera un rol con un nombre heredado de los objetos de JavaScript (por ejemplo `constructor`), la tabla devolvería una función en vez de una ruta. El servidor solo emite los tres roles de la tabla de usuarios (restricción `CHECK` en la base), por lo que hoy no es explotable. Un `Map` o un `Object.hasOwn` lo dejaría cerrado; se deja como mejora menor, sin cambiarlo antes de la presentación.
2. La herramienta no revisa la configuración de despliegue (cabeceras de Nginx, HTTPS, cookies `Secure`), que sigue pendiente de la puesta en producción con HTTPS.
3. Complementa, no reemplaza, lo ya verificado: `npm audit` sin vulnerabilidades conocidas en las dependencias (2 de diciembre), ESLint del proyecto sin errores y las pruebas de autorización del backend.
