# Documentación de CONEXSUR

Índice de la documentación del proyecto Plataforma CONEXSUR (Capstone PTY4614, DuocUC). Los documentos técnicos describen el sistema tal como está implementado el 1 de diciembre de 2026 y se contrastaron con el código. El sistema no está desplegado en un servidor; se ejecuta de forma local (ver la guía de inicio).

## Por dónde empezar

| Si necesita… | Lea |
| --- | --- |
| Instalar, ejecutar y probar el sistema, o preparar la demostración | [GUIA_INICIO.md](GUIA_INICIO.md) |
| Entender cómo está construido | [ARQUITECTURA.md](ARQUITECTURA.md), luego [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) y [API.md](API.md) |
| Entender el pago y el control del fraude | [PAGOS.md](PAGOS.md) |
| Revisar la calidad y las pruebas | [PRUEBAS.md](PRUEBAS.md), [REVISION_CRUZADA.md](REVISION_CRUZADA.md) y la carpeta [evidencias](evidencias/) |
| Evaluar el proyecto completo | El informe final, en [informe](informe/) |

## Documentos técnicos

| Documento | Contenido |
| --- | --- |
| [GUIA_INICIO.md](GUIA_INICIO.md) | Instalación en macOS, ejecución en modo de desarrollo, pruebas, preparación de la demostración, Docker, recorrido del código y problemas frecuentes. |
| [ARQUITECTURA.md](ARQUITECTURA.md) | Estilo cliente-servidor de tres capas, módulos y capas del servidor, 11 decisiones de arquitectura (AD-1 a AD-11) con su alternativa, seguridad, despliegue, mapa del código y diagramas. |
| [API.md](API.md) | Referencia de los 43 endpoints: método, ruta, rol, entrada, respuestas y errores, con ejemplos reales. |
| [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) | Diccionario de datos de las 12 tablas de negocio: columnas, tipos, restricciones, índices, disparadores y migraciones. |
| [PAGOS.md](PAGOS.md) | Pagos manuales por transferencia con comprobante y en efectivo con recibo: estados, reglas, intentos máximos y fraude. |
| [PRUEBAS.md](PRUEBAS.md) | Estrategia de pruebas, trazabilidad entre historias y pruebas, resultados de las 93 pruebas automáticas, restricciones de la base, concurrencia, revisión cruzada y limitaciones. |
| [REVISION_CRUZADA.md](REVISION_CRUZADA.md) | Los 22 casos manuales, las dos rondas, el defecto D-01 y la evidencia de cada caso. |
| [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md) | Por qué la producción exige HTTPS y cómo publicarlo con Nginx y un certificado. Probado con un certificado autofirmado; la demostración con túnel de Cloudflare está en `docs/verificacion/demo_https_tunel.md`. |
| [ENTREGA_GIT.md](ENTREGA_GIT.md) | Cómo subir el trabajo a GitHub desde las cuentas de los dos integrantes, con los commits, las etiquetas y la evidencia del aporte. |

## Carpetas

| Carpeta | Contenido |
| --- | --- |
| [gestion](gestion/) | Gestión Ágil de la evaluación 2 (artefactos 1 a 13 y anexos), versión 1.3, en `.docx` y `.pdf`. |
| [informe](informe/) | Informe final (pauta 2.7) en `.docx` y `.pdf`, y el formulario de la guía 2.6. |
| [diagramas](diagramas/) | 9 diagramas en `.png` con sus fuentes y el comando para regenerarlos. |
| [capturas](capturas/) | 17 capturas del sistema con datos de demostración, y el script que las genera. |
| [evidencias](evidencias/) | Planilla de pruebas y defectos, salidas de `npm test` y de la calidad de código, prueba de restauración del respaldo y capturas de la revisión cruzada. |
| [verificacion](verificacion/) | Verificación de las restricciones de la base de datos, salida del experimento de concurrencia, prueba de carga local, análisis estático de seguridad con su revisión, prueba de humo del cliente web y scripts que generan los ejemplos de la API y las capturas. |
| [video](video/) | Video de demostración (4 min 51 s, sin audio). |
| [historico](historico/) | Versiones anteriores que ya no reflejan el sistema. No son referencia técnica. |

La carpeta `Documentos` de la raíz del repositorio contiene los formularios y las pautas del curso (Fase 1 y Fase 2) y el informe de avance.
