# CONEXSUR

Plataforma web de gestión, agendamiento y pagos para un proveedor de internet y TV cable del sur de Chile. Proyecto Capstone PTY4614 (DuocUC), 2026. Equipo: Renato Huaiquil (servidor y base de datos) y Tomás Galdames (pantallas del cliente web).

El sistema tiene tres vistas según el rol:

- **Administrador:** gestiona clientes, el calendario técnico y los pagos (revisa comprobantes, aprueba, rechaza o marca fraude).
- **Técnico:** ve su agenda de visitas y puede registrar cobros en efectivo con recibo.
- **Cliente:** usa un portal pensado para el teléfono, donde agenda visitas técnicas y paga sus boletas por transferencia con comprobante.

## Estado (2 de diciembre de 2026)

| Aspecto | Estado |
| --- | --- |
| Historias | 10 de las 11 historias de prioridad Alta están implementadas: HU-01, 03, 04, 07, 08, 09, 12, 13, 14 y 15. Falta HU-21 (despliegue y aceptación con CONEXSUR). |
| Pagos | Manuales, sin pasarela de pago: transferencia con comprobante y efectivo con recibo ([docs/PAGOS.md](docs/PAGOS.md)). |
| Pruebas | 93 automáticas sobre PostgreSQL real, 16 verificaciones de restricciones de la base, 4 experimentos de concurrencia y 22 casos manuales ejecutados con apoyo de IA. Además, un análisis estático de seguridad, una prueba de carga local y una prueba de humo del cliente web ([docs/PRUEBAS.md](docs/PRUEBAS.md)). |
| Despliegue | No está desplegado en un servidor. La configuración con HTTPS se probó con un certificado autofirmado ([docs/DESPLIEGUE_HTTPS.md](docs/DESPLIEGUE_HTTPS.md)). Además, el 2 de diciembre se ejecutó la aplicación desde un computador local, en modo desarrollo, por HTTPS con un certificado válido mediante un túnel de Cloudflare ([demo_https_tunel.md](docs/verificacion/demo_https_tunel.md)); no es un despliegue en producción. |
| Mejoras posteriores | El 2 de diciembre se agregaron, fuera de las historias del informe: cierre de la visita por el técnico con una nota (M-01), cancelación de visitas (M-02), catálogo de productos con promociones (M-03) y pedidos que el administrador confirma, despacha y entrega (M-04). No hay pago en línea ni carrito de compras. Código escrito con Claude (IA), sin revisión de pares; ver [docs/PRUEBAS.md](docs/PRUEBAS.md) sección 12.1. |
| Aceptación | No se hizo la prueba de aceptación con CONEXSUR. |

## Estructura

```text
client/    Aplicación web: React 19, React Router, Tailwind CSS 4 y Vite
server/    API: Node.js 22 y Express 5; base de datos en db/ (4 migraciones) y 93 pruebas en tests/
ops/       Respaldo diario de la base y prueba de restauración
docs/      Documentación técnica, diagramas, capturas, evidencias y entregables (ver docs/README.md)
Documentos/  Formularios y pautas del curso
docker-compose.yml, docker-compose.https.yml, .env.example
```

La API es un monolito modular con once módulos (auth, clientes, planes, visitas, técnicos, portal, resumen, boletas, pagos, productos y pedidos). Cada módulo sigue el patrón `rutas → controlador → servicio → repositorio`, con `esquemas` que validan la entrada con zod; el SQL vive solo en los repositorios. Los pagos no tienen controlador: sus rutas llaman al servicio.

## Ejecutar en desarrollo

Requisitos: Node.js 22 o superior y PostgreSQL 16. Instrucciones paso a paso (macOS) en [docs/GUIA_INICIO.md](docs/GUIA_INICIO.md).

```bash
# 1. Bases de datos
createdb conexsur
createdb conexsur_test

# 2. API
cd server
cp .env.example .env            # completar DATABASE_URL y JWT_SECRETO
cp .env.test.example .env.test  # completar DATABASE_URL de la base de pruebas
npm install
npm run migrar                  # aplica db/*.sql
npm run semilla                 # datos de demostración (clave Demo1234!)
npm run dev                     # http://localhost:3000

# 3. Cliente web (en otra terminal)
cd client
npm install
npm run dev                     # http://localhost:5173
```

Usuarios de demostración (clave `Demo1234!`, solo en datos de prueba): `admin@conexsur.cl`, `tecnico@conexsur.cl`, `tecnico2@conexsur.cl` y `cliente@conexsur.cl`. Abre el sitio con `localhost`, no con `127.0.0.1`.

## Pruebas

```bash
cd server
npm test                        # 93 pruebas; borran los datos de la base de .env.test
npm run lint && npm run format:check
```

Los comandos de las verificaciones de restricciones y de concurrencia, de la prueba de carga, del análisis de seguridad y de la prueba de humo, y todos los resultados, están en [docs/PRUEBAS.md](docs/PRUEBAS.md).

## Docker y HTTPS

```bash
cp .env.example .env            # completar claves y los datos de la cuenta que recibe las transferencias
docker compose up -d --build    # db, api, respaldo y web
```

La API corre con `NODE_ENV=production`, y en producción la cookie de sesión lleva el atributo `Secure`: el despliegue necesita HTTPS (`docker-compose.https.yml`, guía en [docs/DESPLIEGUE_HTTPS.md](docs/DESPLIEGUE_HTTPS.md)). Para probar o mostrar el sistema sin HTTPS se usa el modo de desarrollo.

## Seguridad aplicada

- Claves con scrypt y sal única; bloqueo de la cuenta por 15 minutos tras 5 intentos fallidos y límite de solicitudes por IP.
- Sesión en cookie `httpOnly` con `SameSite=Strict` (y `Secure` en producción) y verificación de `Origin`.
- Validación de toda entrada con zod, consultas SQL parametrizadas y errores sin detalles internos.
- Autorización por rol en el servidor y auditoría de las acciones relevantes.
- Comprobantes validados por tipo, firma del archivo y tamaño (5 MB), con hash SHA-256 para detectar reutilización.
- Reglas críticas (cruces de agenda, pagos duplicados, transiciones de estado) garantizadas por la base de datos.
- Variables de entorno validadas al iniciar; los archivos `.env` no se versionan.

Los límites de esta verificación (sin prueba de aceptación, sin pruebas de penetración, y carga medida solo en local con datos de demostración) están en [docs/PRUEBAS.md](docs/PRUEBAS.md), sección 13.

## Documentación

El índice completo está en [docs/README.md](docs/README.md): arquitectura, API, modelo de datos, pagos, pruebas, revisión cruzada, despliegue, entrega a GitHub, diagramas, capturas, gestión del proyecto e informe final.
