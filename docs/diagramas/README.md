# Diagramas

Nueve diagramas del sistema, todos con su archivo fuente en [`fuentes/`](fuentes/) para poder regenerarlos. Representan el sistema implementado al 1 de diciembre de 2026 (con pagos manuales, sin pasarela de pago).

| Diagrama | Qué muestra | Fuente | Herramienta |
| --- | --- | --- | --- |
| [`01_casos_de_uso.png`](01_casos_de_uso.png) | Casos de uso de los tres actores (cliente, técnico y administrador) para las 10 historias implementadas, con sus casos incluidos y extendidos. Los casos de pagos aparecen sombreados. | `fuentes/01_casos_de_uso.dot` | Graphviz |
| [`02_componentes.png`](02_componentes.png) | Componentes: cliente web React, Nginx, API Express con sus middlewares y nueve módulos, y la base PostgreSQL. | `fuentes/02_componentes.dot` | Graphviz |
| [`03_clases.png`](03_clases.png) | Clases del dominio: Usuario, Cliente, Plan, Visita, Boleta, Pago, Comprobante y Auditoria, con sus relaciones. Los atributos son las columnas de la base. | `fuentes/03_clases.dot` | Graphviz |
| [`04_despliegue.png`](04_despliegue.png) | Despliegue: el navegador y un servidor con cuatro contenedores (`web`, `api`, `respaldo` y `db`). Es la configuración de `docker-compose.yml` y `docker-compose.https.yml`; el sistema no está desplegado en un servidor. | `fuentes/04_despliegue.dot` | Graphviz |
| [`05_er.png`](05_er.png) | Modelo entidad-relación de las 9 tablas de negocio, generado a partir del esquema real (migraciones 001 a 003). | `fuentes/05_er.dot` | Graphviz |
| [`06_estados_pago.png`](06_estados_pago.png) | Los seis estados del pago y las transiciones permitidas, que la base de datos hace cumplir con un disparador. | `fuentes/06_estados_pago.dot` | Graphviz |
| [`07_secuencia_visita.png`](07_secuencia_visita.png) | Secuencia de HU-07 y HU-09: disponibilidad, solicitud con bloqueo consultivo, confirmación por el administrador y rechazo de cruces de horario (error `23P01` convertido en 409). | `fuentes/07_secuencia_visita.mmd` | Mermaid |
| [`08_secuencia_pago.png`](08_secuencia_pago.png) | Secuencia completa de un pago por transferencia (HU-14 y HU-15): comprobante, reporte, revisión y aprobación en una transacción. | `fuentes/08_secuencia_pago.mmd` | Mermaid |
| [`09_mapa_de_actores.png`](09_mapa_de_actores.png) | Mapa de actores: equipo de desarrollo, CONEXSUR y usuarios finales, con su influencia, su interés y sus relaciones (registro de stakeholders de la Gestión Ágil). | `fuentes/09_mapa_de_actores.py` | matplotlib |

Los diagramas 01 a 04 y 06 a 08 siguen la notación UML (Object Management Group, 2017); el 05 es un modelo entidad-relación y el 09, un mapa de actores.

## Cómo regenerarlos

Desde la carpeta `docs/diagramas`:

```bash
# Diagramas 01 a 06 (Graphviz; la resolución está definida dentro de cada archivo .dot)
dot -Tpng fuentes/05_er.dot -o 05_er.png

# Diagramas 07 y 08 (Mermaid CLI: npm install -g @mermaid-js/mermaid-cli)
mmdc -i fuentes/07_secuencia_visita.mmd -o 07_secuencia_visita.png -c fuentes/mermaid-config.json -p fuentes/mermaid-pp.json -s 2 -b white

# Diagrama 09 (matplotlib: pip install matplotlib)
python3 fuentes/09_mapa_de_actores.py
```

`fuentes/mermaid-config.json` define los colores y los tamaños de los diagramas de secuencia. `fuentes/mermaid-pp.json` indica a Mermaid CLI qué Chrome usar: contiene la ruta del equipo donde se generaron (`/usr/bin/google-chrome`); en otro equipo se cambia o se quita esa línea.

El 1 de diciembre de 2026 se volvieron a generar los nueve diagramas desde sus fuentes y los archivos `.png` resultaron idénticos a los de esta carpeta.

## Dónde se usan

[ARQUITECTURA.md](../ARQUITECTURA.md) (sección 13) indica qué diagrama ilustra cada decisión. El informe final incluye los diagramas de componentes, entidad-relación, estados del pago y secuencia del pago en la sección 5, y el resto en el Anexo G.
