import { Router } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { autenticar } from '../../middlewares/autenticar.js';
import { autorizar } from '../../middlewares/autorizar.js';
import { validar } from '../../middlewares/validar.js';
import { TAMANO_MAX_COMPROBANTE, TIPOS_COMPROBANTE } from '../../config/pagos.js';
import { esquemaIdParam, esquemaTransferencia, esquemaEfectivo, esquemaMotivo, esquemaFiltroPagos } from './pagos.esquemas.js';
import * as servicio from './pagos.servicio.js';

const limiteSubida = rateLimit({
  windowMs: 15 * 60_000,
  limit: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { codigo: 'DEMASIADAS_SOLICITUDES', mensaje: 'Demasiados archivos subidos. Espera unos minutos.' } },
});

const r = Router();
r.use(autenticar);

// ----- Cliente -----
r.get('/instrucciones', autorizar('cliente'), (_req, res) => res.json(servicio.instrucciones()));
r.get('/mios', autorizar('cliente'), async (req, res) => res.json({ pagos: await servicio.misPagos(req.usuario.id) }));
r.post('/transferencia', autorizar('cliente'), validar(esquemaTransferencia), async (req, res) =>
  res.status(201).json({ pago: await servicio.reportarTransferencia(req.usuario, req.body) }),
);

// ----- Subida de comprobantes (cliente, técnico o administrador). El cuerpo es el archivo en binario. -----
r.post('/comprobantes', limiteSubida, express.raw({ type: TIPOS_COMPROBANTE, limit: TAMANO_MAX_COMPROBANTE }), async (req, res) => {
  const tipo = (req.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const comprobante = await servicio.subirComprobante({ usuarioId: req.usuario.id, tipo, contenido: req.body });
  res.status(201).json({ comprobante });
});

// ----- Efectivo: administrador o técnico presentes en el domicilio -----
r.post('/efectivo', autorizar('administrador', 'tecnico'), validar(esquemaEfectivo), async (req, res) =>
  res.status(201).json({ pago: await servicio.registrarEfectivo(req.usuario, req.body) }),
);

// ----- Administrador -----
r.get('/', autorizar('administrador'), validar(esquemaFiltroPagos, 'query'), async (req, res) =>
  res.json(await servicio.listarPagos(req.query)),
);
r.get('/:id', autorizar('administrador'), validar(esquemaIdParam, 'params'), async (req, res) =>
  res.json({ pago: await servicio.obtenerPago(req.params.id) }),
);

r.get('/:id/comprobante', validar(esquemaIdParam, 'params'), async (req, res) => {
  const c = await servicio.obtenerComprobante(req.params.id, req.usuario);
  res.set({ 'Content-Type': c.tipo, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store' });
  res.send(c.contenido);
});

r.post('/:id/aprobar', autorizar('administrador'), validar(esquemaIdParam, 'params'), async (req, res) =>
  res.json(await servicio.resolverPago(req.usuario, req.params.id, 'aprobar')),
);
for (const accion of ['rechazar', 'anular', 'fraude']) {
  r.post(`/:id/${accion}`, autorizar('administrador'), validar(esquemaIdParam, 'params'), validar(esquemaMotivo), async (req, res) =>
    res.json(await servicio.resolverPago(req.usuario, req.params.id, accion, req.body.motivo)),
  );
}

export default r;
