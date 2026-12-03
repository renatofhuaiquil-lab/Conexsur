# Guía para grabar el video de demostración

Dura unos 4 minutos. Se graba con la grabadora de pantalla del Mac, con el sistema funcionando en tu computador.

## 1. Antes de grabar (10 minutos)

1. Comprueba que PostgreSQL responde. En la Terminal: `psql -U postgres -l` (pide tu contraseña). Debe aparecer la lista con `conexsur` y `conexsur_test`. Si dice *connection refused*, reinicia el Mac: el servicio de PostgreSQL arranca solo.
2. Abre VS Code con la carpeta del proyecto. Abre tres terminales con el botón **+** del panel de terminal.
3. Cierra los programas que no se vean bien en pantalla (WhatsApp, correo, notificaciones). En el Mac activa *No molestar*.

## 2. Levantar el sistema

**Terminal 1: API y datos de demostración**

```bash
cd server
npm run semilla -- --limpiar     # deja los datos de demostración con la semana actual
npm run dev                      # debe decir: API CONEXSUR escuchando en el puerto 3000
```

Haz la semilla antes de arrancar la API, nunca con la API encendida, porque borra los usuarios y las sesiones abiertas dejan de servir.

**Terminal 2: cliente**

```bash
cd client
npm run dev                      # abre http://localhost:5173
```

**Terminal 3: pruebas automáticas** (déjala lista; se ejecuta durante el video)

```bash
cd server
npm test                         # debe terminar con: pass 27 / fail 0
```

Abre `http://localhost:5173` en Chrome, usando `localhost` y no `127.0.0.1`. Si queda una sesión abierta de antes, usa una ventana de incógnito.

Usuarios de demostración (clave `Demo1234!`): `admin@conexsur.cl`, `tecnico@conexsur.cl`, `cliente@conexsur.cl`.

**Si algo falla**

| Mensaje | Qué hacer |
|---|---|
| `EADDRINUSE ... :3000` o `:5173` | El puerto está ocupado. `lsof -i :3000` muestra el número PID; luego `kill -9 PID`. Vuelve a ejecutar el comando. |
| `Origen no permitido` al iniciar sesión | Abriste `127.0.0.1`. Usa `http://localhost:5173`. |
| `connection refused` o `ECONNREFUSED 5432` | PostgreSQL no está encendido. Reinicia el Mac. |
| `password authentication failed` | La clave en `server/.env` (`DATABASE_URL`) no es la de PostgreSQL. |
| Pantalla de login sin usuarios | No se corrió la semilla. Detén la API (`Ctrl + C`), ejecuta `npm run semilla -- --limpiar` y vuelve a arrancarla. |

## 3. Cómo grabar en el Mac

1. Pulsa `Cmd + Shift + 5`.
2. Elige *Grabar pantalla completa* (o *Grabar porción seleccionada* para el navegador).
3. En *Opciones* elige tu micrófono para narrar y guarda en *Escritorio*.
4. Pulsa *Grabar*. Para terminar, haz clic en el ícono de detener de la barra de menú.
5. El archivo queda en el Escritorio como `.mov`. Si el curso pide mp4, ábrelo con QuickTime y usa *Archivo → Exportar como → 1080p*.

Para mostrar el portal como en un teléfono: en Chrome pulsa `Cmd + Option + I` y luego `Cmd + Shift + M` (barra de dispositivos), y elige un modelo como iPhone 12 Pro.

## 4. Guion (cada bloque es una toma continua; puedes cortar y unir después)

| Tiempo | Qué mostrar | Qué decir, con tus palabras |
|---|---|---|
| 0:00 | La página del repositorio en GitHub y la carpeta del proyecto en VS Code | Nombres, proyecto y para quién es: un proveedor de internet del sur de Chile que gestiona todo por WhatsApp. |
| 0:25 | Terminal 3: `npm test` | Son 27 pruebas automáticas contra una base de datos real: login, bloqueo por intentos, RUT, agenda y cruces de horario. |
| 0:50 | Login como `admin@conexsur.cl` y el Resumen | Panel del administrador: visitas de hoy, solicitudes por confirmar, clientes activos y por cobrar. |
| 1:20 | Clientes → *Nuevo cliente*. Primero RUT `12.345.678-9` (error) y luego `12.345.678-5` con un plan. Abrir la ficha y pulsar *Cortar servicio* y *Reactivar servicio* | El RUT se valida con dígito verificador y no se aceptan duplicados. El cambio de estado queda registrado con quién y cuándo. |
| 2:00 | Ventana de incógnito con vista de teléfono: login como `cliente@conexsur.cl`, Inicio, *Agendar visita* (tipo, día, hora) y *Confirmar solicitud* | El cliente ve su plan y su estado, y agenda en 3 pasos. Solo se ofrecen horarios libres. Al terminar recibe un código VT. |
| 2:50 | Como administrador: *Calendario técnico*, abrir la solicitud nueva, elegir técnico y *Confirmar visita* | La base de datos impide que un técnico tenga dos visitas confirmadas a la misma hora, aunque dos administradores confirmen a la vez. |
| 3:25 | Login como `tecnico@conexsur.cl` → *Mi agenda* | El técnico solo ve lo que le asignaron. |
| 3:40 | Como cliente: *Pagos* | La boleta pendiente con su vencimiento. El pago con Mercado Pago está diseñado y se construye en el Ciclo 2. |
| 3:55 | Cierre | Lo siguiente: pagos con Mercado Pago (Ciclo 2) y despliegue con prueba de aceptación (Ciclo 3). Se declara el uso de Claude en el desarrollo, tal como dice el Anexo A del documento de gestión. |

Ensaya una vez sin grabar. Si te equivocas, sigue hablando y corta esa parte después, o repite solo ese bloque.

## 5. Antes de entregar

1. En tu carpeta del proyecto, reemplaza en `docs/` los archivos `Arquitectura_CONEXSUR_Evaluacion2.docx` y `.pdf` por las versiones nuevas (las viejas tienen un campo pendiente), y súbelos con *Source Control → Commit → Sync Changes*.
2. Comprueba en la página del repositorio que no aparecen `.env`, `.env.test` ni `node_modules`.
3. Revisa que el tablero de Jira tenga las 5 columnas y que cada tarjeta esté donde dice el Word (ver sección 4 de `GUIA_INICIO.md`).
