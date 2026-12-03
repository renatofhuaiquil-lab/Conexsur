# Histórico

Versiones anteriores que ya no reflejan el sistema. Se conservan como historial del proyecto y **no deben usarse como referencia técnica**: parte de ellos describe el pago en línea con Mercado Pago, que se reemplazó el 5 de noviembre de 2026 por pagos manuales (ver [PAGOS.md](../PAGOS.md)), y el resto quedó superado por documentos más recientes.

| Archivo | Qué es | Por qué quedó obsoleto |
| --- | --- | --- |
| `Arquitectura_CONEXSUR_Evaluacion2.docx` y `.pdf` | Documento de arquitectura (versión 1.0 de octubre, con los cambios del 18 de noviembre de 2026) | Registra las decisiones AD-4 a AD-6 sobre Mercado Pago. Lo reemplazan [ARQUITECTURA.md](../ARQUITECTURA.md) (decisiones AD-1 a AD-11) y la sección 5 del informe final. |
| `build_arquitectura.js` | Script que generaba el documento anterior | Genera ese documento. |
| `INTEGRACION_MERCADOPAGO.md` | Investigación del 18 de octubre sobre la integración con Mercado Pago Checkout Pro | La pasarela se descartó y no se usa. |
| `INTEGRACION_PAGOS.md` | Guía del 16 de noviembre del modelo de pagos manuales (transferencia con comprobante y efectivo) | La reemplaza [PAGOS.md](../PAGOS.md), contrastada con el código el 1 de diciembre de 2026. |
| `GUIA_VIDEO.md` | Guía para grabar el video de demostración de octubre con la grabadora de pantalla del Mac | El video se grabó de nuevo (`docs/video/demo_conexsur_v2.mp4`). |
| `demo_conexsur.mp4` | Video de demostración de octubre | Muestra el sistema antes de los pagos manuales. |
| `video_octubre/` | Los cuatro tramos grabados que se unieron en ese video | Mismo motivo. |
| `capturas.py` y `grabar.py` | Scripts de octubre que generaron las capturas y el video | Usan rutas del equipo donde se escribieron y no se actualizaron a las pantallas actuales. Los reemplazan `docs/verificacion/capturar_pantallas.py` y las capturas de [capturas/](../capturas/). |
| `Guia_2_4_Desarrollo_Proyecto_APT_CONEXSUR.docx` | Formulario institucional de la guía 2.4 (desarrollo del proyecto) | Es de la entrega de avance. El de la guía 2.6 está en `docs/informe`. |
