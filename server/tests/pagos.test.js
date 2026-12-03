// Pagos manuales: boletas mensuales, transferencia con comprobante, efectivo y revisión del administrador.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db/pool.js';
import { prepararBd, crearUsuario, iniciarServidor, crearCliente } from './ayudas.js';

const CLAVE = 'Clave1234!';
let srv, admin, tecnico, cliA, cliB, cliD;
let clienteA, clienteB, clienteC, clienteD, adminId;
let bolA, bolB, bolD; // boletas de cada cliente, de la más antigua a la más nueva

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
const periodoHace = (meses) => {
  const [a, m] = hoy.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - meses, 1));
  return d.toISOString().slice(0, 7);
};

let contador = 0;
const archivo = (tipo = 'image/png') => {
  contador += 1;
  const firma = { 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff], 'application/pdf': [0x25, 0x50, 0x44, 0x46] }[
    tipo
  ];
  return Buffer.concat([Buffer.from(firma), Buffer.from(`-contenido-de-prueba-${contador}`)]);
};

async function subirComprobante(cli, contenido = archivo(), tipo = 'image/png') {
  const r = await cli.subir('/pagos/comprobantes', tipo, contenido);
  assert.equal(r.estado, 201, JSON.stringify(r.cuerpo));
  return r.cuerpo.comprobante.id;
}

async function reportar(cli, boletas, extra = {}) {
  const comprobanteId = extra.comprobanteId ?? (await subirComprobante(cli));
  contador += 1;
  return cli.post('/pagos/transferencia', {
    boletaIds: boletas.map((b) => b.id),
    montoClp: boletas.reduce((s, b) => s + b.montoClp, 0),
    nroOperacion: `OPERACION-${contador}`,
    bancoOrigen: 'Banco Estado',
    fechaPago: hoy,
    comprobanteId,
    ...extra,
  });
}

const boletasDe = async (clienteId) =>
  (await pool.query(`SELECT id, estado, monto_clp AS "montoClp" FROM boletas WHERE cliente_id = $1 ORDER BY periodo`, [clienteId])).rows;
const estadoBoleta = async (id) => (await pool.query('SELECT estado FROM boletas WHERE id = $1', [id])).rows[0].estado;

async function crearClienteConUsuario(correo, rut, planId, estado = 'activo') {
  const usuarioId = await crearUsuario(correo, 'cliente');
  const { rows } = await pool.query(
    `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna, plan_id, estado_servicio) VALUES ($1,$2,$3,'Calle 1','Puerto Montt',$4,$5) RETURNING id`,
    [usuarioId, rut, `Cliente ${correo}`, planId, estado],
  );
  return rows[0].id;
}

async function entrar(correo) {
  const c = crearCliente(srv.base);
  assert.equal((await c.post('/auth/login', { correo, clave: CLAVE })).estado, 200);
  return c;
}

before(async () => {
  await prepararBd();
  adminId = await crearUsuario('admin@x.cl', 'administrador');
  await crearUsuario('tec@x.cl', 'tecnico');
  const {
    rows: [plan],
  } = await pool.query(`INSERT INTO planes (nombre, velocidad_mbps, precio_clp) VALUES ('Plan de pruebas de pagos', 600, 19990)
     ON CONFLICT (nombre) DO UPDATE SET precio_clp = 19990 RETURNING id`);
  clienteA = await crearClienteConUsuario('a@x.cl', '11111111-1', plan.id);
  clienteB = await crearClienteConUsuario('b@x.cl', '22222222-2', plan.id);
  clienteC = await crearClienteConUsuario('c@x.cl', '33333333-3', plan.id, 'cortado');
  srv = await iniciarServidor();
  admin = await entrar('admin@x.cl');
  tecnico = await entrar('tec@x.cl');
  cliA = await entrar('a@x.cl');
  cliB = await entrar('b@x.cl');
  // Cinco meses anteriores para A y B; el cliente D nace después y solo tiene la boleta del mes actual.
  for (let m = 5; m >= 1; m--) await admin.post('/boletas/generar', { periodo: periodoHace(m) });
  clienteD = await crearClienteConUsuario('d@x.cl', '44444444-4', plan.id);
  await admin.post('/boletas/generar', { periodo: periodoHace(0) });
  cliD = await entrar('d@x.cl');
  [bolA, bolB, bolD] = await Promise.all([boletasDe(clienteA), boletasDe(clienteB), boletasDe(clienteD)]);
});
after(async () => {
  await srv.cerrar();
  await pool.end();
});

// ---------------------------------------------------------------- Boletas

test('Boletas: se generan una por cliente activo con plan, con vencimiento el día 10', async () => {
  assert.equal(bolA.length, 6);
  assert.equal(bolD.length, 1);
  assert.equal((await boletasDe(clienteC)).length, 0, 'el cliente con el servicio cortado no se factura');
  const {
    rows: [b],
  } = await pool.query(`SELECT to_char(vencimiento, 'DD') AS dia, monto_clp FROM boletas WHERE id = $1`, [bolA[0].id]);
  assert.equal(b.dia, '10');
  assert.equal(b.monto_clp, 19990);
});

test('Boletas: generar el mismo periodo dos veces no duplica', async () => {
  const r = await admin.post('/boletas/generar', { periodo: periodoHace(0) });
  assert.equal(r.estado, 201);
  assert.equal(r.cuerpo.creadas, 0);
  assert.equal(r.cuerpo.yaExistian, 3);
});

test('Boletas: no se generan más allá del mes siguiente y solo el administrador puede hacerlo', async () => {
  assert.equal((await admin.post('/boletas/generar', { periodo: periodoHace(-3) })).estado, 400);
  assert.equal((await admin.post('/boletas/generar', { periodo: '2026-13' })).estado, 400);
  assert.equal((await tecnico.post('/boletas/generar', { periodo: periodoHace(0) })).estado, 403);
  assert.equal((await cliA.post('/boletas/generar', { periodo: periodoHace(0) })).estado, 403);
});

test('Portal: la boleta muestra su código para la glosa y el estado del pago', async () => {
  const r = await cliD.get('/portal/boletas');
  assert.match(r.cuerpo.boletas[0].codigo, /^CNX-\d{6}$/);
  assert.equal(r.cuerpo.boletas[0].pagoEstado, null);
});

// ---------------------------------------------------------------- Instrucciones y comprobantes

test('Instrucciones: solo el cliente ve los datos de la cuenta', async () => {
  const r = await cliA.get('/pagos/instrucciones');
  assert.equal(r.estado, 200);
  assert.ok(r.cuerpo.cuenta.numero);
  assert.ok(r.cuerpo.reglas.length >= 3);
  assert.equal((await admin.get('/pagos/instrucciones')).estado, 403);
});

test('Comprobante: acepta JPG, PNG y PDF, y rechaza otros tipos o contenido que no corresponde', async () => {
  for (const tipo of ['image/jpeg', 'image/png', 'application/pdf']) {
    assert.equal((await cliA.subir('/pagos/comprobantes', tipo, archivo(tipo))).estado, 201, tipo);
  }
  // Declara PNG pero el contenido es otro: se rechaza por la firma del archivo.
  assert.equal((await cliA.subir('/pagos/comprobantes', 'image/png', Buffer.from('<script>alert(1)</script>'))).estado, 415);
  assert.equal((await cliA.subir('/pagos/comprobantes', 'image/jpeg', archivo('image/png'))).estado, 415);
  // Tipo no permitido (el cuerpo no se interpreta como archivo).
  assert.equal((await cliA.subir('/pagos/comprobantes', 'text/html', Buffer.from('<b>x</b>'))).estado, 415);
});

test('Comprobante: más de 5 MB se rechaza con 413', async () => {
  const grande = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(5 * 1024 * 1024 + 10)]);
  assert.equal((await cliA.subir('/pagos/comprobantes', 'image/png', grande)).estado, 413);
});

test('Comprobante: exige sesión', async () => {
  assert.equal((await crearCliente(srv.base).subir('/pagos/comprobantes', 'image/png', archivo())).estado, 401);
});

// ---------------------------------------------------------------- Transferencia

test('Transferencia: el monto debe ser exacto', async () => {
  const r = await reportar(cliA, [bolA[0]], { montoClp: 15000 });
  assert.equal(r.estado, 400);
  assert.match(r.cuerpo.error.mensaje, /exactamente \$19\.990/);
});

test('Transferencia: no se puede pagar la boleta de otro cliente', async () => {
  const r = await reportar(cliA, [bolB[0]]);
  assert.equal(r.estado, 404);
});

test('Transferencia: la fecha no puede ser futura ni muy antigua', async () => {
  assert.equal((await reportar(cliA, [bolA[0]], { fechaPago: '2099-01-01' })).estado, 400);
  assert.equal((await reportar(cliA, [bolA[0]], { fechaPago: '2020-01-01' })).estado, 400);
  assert.equal((await reportar(cliA, [bolA[0]], { fechaPago: '2026-02-31' })).estado, 400);
});

test('Transferencia: queda en revisión, la boleta sigue pendiente y el cliente ve el estado', async () => {
  const r = await reportar(cliA, [bolA[0]], { nroOperacion: 'ABC-12345', bancoOrigen: 'Banco Estado' });
  assert.equal(r.estado, 201, JSON.stringify(r.cuerpo));
  assert.equal(r.cuerpo.pago.estado, 'en_revision');
  assert.equal(r.cuerpo.pago.nroOperacion, 'ABC-12345');
  assert.equal(r.cuerpo.pago.boletas.length, 1);
  assert.equal(await estadoBoleta(bolA[0].id), 'pendiente');
  const mios = await cliA.get('/pagos/mios');
  assert.equal(mios.cuerpo.pagos[0].estado, 'en_revision');
  assert.equal('clienteRut' in mios.cuerpo.pagos[0], false);
});

test('Transferencia: el mismo número de operación, el mismo comprobante o la misma boleta no se reutilizan', async () => {
  // Mismo número de operación y banco en otra boleta (aunque cambien mayúsculas).
  const op = await reportar(cliA, [bolA[1]], { nroOperacion: 'abc-12345', bancoOrigen: 'BANCO ESTADO' });
  assert.equal(op.estado, 409);
  assert.match(op.cuerpo.error.mensaje, /número de operación/);
  // Mismo archivo subido de nuevo: el hash coincide con el de un pago vivo.
  const repetido = archivo();
  const primero = await reportar(cliA, [bolA[1]], { comprobanteId: await subirComprobante(cliA, repetido) });
  assert.equal(primero.estado, 201);
  const otraVez = await reportar(cliA, [bolA[2]], { comprobanteId: await subirComprobante(cliA, repetido) });
  assert.equal(otraVez.estado, 409);
  assert.match(otraVez.cuerpo.error.mensaje, /comprobante/);
  // La misma boleta ya tiene un pago en revisión.
  const boleta = await reportar(cliA, [bolA[1]]);
  assert.equal(boleta.estado, 409);
  assert.match(boleta.cuerpo.error.mensaje, /ya tiene un pago/);
});

test('Transferencia: un comprobante subido por otra persona no se puede usar', async () => {
  const ajeno = await subirComprobante(cliB);
  assert.equal((await reportar(cliA, [bolA[2]], { comprobanteId: ajeno })).estado, 404);
});

test('Transferencia: una sola transferencia puede pagar varias boletas', async () => {
  const r = await reportar(cliB, [bolB[0], bolB[1]]);
  assert.equal(r.estado, 201);
  assert.equal(r.cuerpo.pago.montoClp, 39980);
  assert.equal(r.cuerpo.pago.boletas.length, 2);
});

// ---------------------------------------------------------------- Revisión del administrador

test('Revisión: solo el administrador lista y resuelve pagos', async () => {
  const lista = await admin.get('/pagos?estado=en_revision');
  assert.equal(lista.estado, 200);
  assert.ok(lista.cuerpo.pagos.length >= 3);
  assert.equal((await cliA.get('/pagos')).estado, 403);
  assert.equal((await tecnico.get('/pagos')).estado, 403);
  const id = lista.cuerpo.pagos[0].id;
  assert.equal((await cliA.post(`/pagos/${id}/aprobar`)).estado, 403);
  assert.equal((await tecnico.post(`/pagos/${id}/aprobar`)).estado, 403);
  assert.equal((await admin.get('/pagos?estado=inventado')).estado, 400);
});

test('Revisión: aprobar marca las boletas como pagadas y queda registrado quién lo hizo', async () => {
  const {
    cuerpo: { pagos },
  } = await admin.get('/pagos?estado=en_revision');
  const pago = pagos.find((p) => p.nroOperacion === 'ABC-12345');
  const r = await admin.post(`/pagos/${pago.id}/aprobar`);
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.pago.estado, 'aprobado');
  assert.equal(r.cuerpo.pago.revisadoPor, 'Usuario administrador');
  assert.equal(await estadoBoleta(bolA[0].id), 'pagada');
  const portal = await cliA.get('/portal/boletas');
  assert.equal(portal.cuerpo.boletas.find((b) => b.id === bolA[0].id).estado, 'pagada');
  const { rows } = await pool.query(`SELECT usuario_id FROM auditoria WHERE accion = 'pago.aprobar' AND entidad_id = $1`, [pago.id]);
  assert.equal(rows[0].usuario_id, adminId);
  // No se aprueba dos veces.
  assert.equal((await admin.post(`/pagos/${pago.id}/aprobar`)).estado, 409);
});

test('Revisión: rechazar exige motivo, deja la boleta por cobrar y permite reintentar hasta 3 veces', async () => {
  const boleta = bolA[3];
  const contenido = archivo();
  let ultimo;
  for (let intento = 1; intento <= 3; intento++) {
    const r = await reportar(cliA, [boleta], { nroOperacion: 'REINTENTO-1', comprobanteId: await subirComprobante(cliA, contenido) });
    assert.equal(r.estado, 201, `intento ${intento}: ${JSON.stringify(r.cuerpo)}`);
    ultimo = r.cuerpo.pago;
    assert.equal((await admin.post(`/pagos/${ultimo.id}/rechazar`, {})).estado, 400, 'sin motivo');
    const rech = await admin.post(`/pagos/${ultimo.id}/rechazar`, { motivo: 'El monto no aparece en la cartola.' });
    assert.equal(rech.estado, 200);
    assert.equal(rech.cuerpo.pago.estado, 'rechazado');
  }
  assert.equal(await estadoBoleta(boleta.id), 'pendiente');
  const cuarto = await reportar(cliA, [boleta]);
  assert.equal(cuarto.estado, 409);
  assert.match(cuarto.cuerpo.error.mensaje, /máximo de intentos/);
  const listado = await cliA.get('/portal/boletas');
  assert.equal(
    listado.cuerpo.boletas.find((b) => b.id === boleta.id).bloqueada,
    true,
    'el portal marca la boleta como bloqueada tras 3 rechazos',
  );
  const mios = await cliA.get('/pagos/mios');
  assert.equal(mios.cuerpo.pagos.find((p) => p.id === ultimo.id).motivo, 'El monto no aparece en la cartola.');
});

test('Revisión: una transferencia por dos boletas, aprobada, deja ambas pagadas', async () => {
  const {
    cuerpo: { pagos },
  } = await admin.get('/pagos?estado=en_revision&clienteId=' + clienteB);
  const r = await admin.post(`/pagos/${pagos[0].id}/aprobar`);
  assert.equal(r.estado, 200);
  assert.equal(await estadoBoleta(bolB[0].id), 'pagada');
  assert.equal(await estadoBoleta(bolB[1].id), 'pagada');
});

// ---------------------------------------------------------------- Efectivo

test('Efectivo: lo registra el administrador o un técnico; el cliente no puede', async () => {
  const datos = { clienteId: clienteB, boletaIds: [bolB[2].id], montoClp: 19990, folioRecibo: 'R-0001' };
  assert.equal((await cliB.post('/pagos/efectivo', datos)).estado, 403);
  assert.equal((await crearCliente(srv.base).post('/pagos/efectivo', datos)).estado, 401);
});

test('Efectivo recibido por un técnico queda por rendir hasta que el administrador lo confirma', async () => {
  const r = await tecnico.post('/pagos/efectivo', { clienteId: clienteB, boletaIds: [bolB[2].id], montoClp: 19990, folioRecibo: 'r-0001' });
  assert.equal(r.estado, 201, JSON.stringify(r.cuerpo));
  assert.equal(r.cuerpo.pago.estado, 'por_rendir');
  assert.equal(r.cuerpo.pago.folioRecibo, 'R-0001');
  assert.equal(r.cuerpo.pago.registradoPor, 'Usuario tecnico');
  assert.equal(await estadoBoleta(bolB[2].id), 'pendiente');
  // El técnico no confirma su propia rendición.
  assert.equal((await tecnico.post(`/pagos/${r.cuerpo.pago.id}/aprobar`)).estado, 403);
  const ok = await admin.post(`/pagos/${r.cuerpo.pago.id}/aprobar`);
  assert.equal(ok.cuerpo.pago.estado, 'aprobado');
  assert.equal(await estadoBoleta(bolB[2].id), 'pagada');
});

test('Efectivo recibido por el administrador queda aprobado de inmediato', async () => {
  const r = await admin.post('/pagos/efectivo', {
    clienteId: clienteB,
    boletaIds: [bolB[3].id],
    montoClp: 19990,
    folioRecibo: 'R-0002',
    comprobanteId: await subirComprobante(admin),
  });
  assert.equal(r.estado, 201);
  assert.equal(r.cuerpo.pago.estado, 'aprobado');
  assert.equal(r.cuerpo.pago.tieneComprobante, true);
  assert.equal(await estadoBoleta(bolB[3].id), 'pagada');
});

test('Efectivo: el folio del recibo no se repite y el monto debe ser exacto', async () => {
  const dup = await admin.post('/pagos/efectivo', { clienteId: clienteB, boletaIds: [bolB[4].id], montoClp: 19990, folioRecibo: 'R-0002' });
  assert.equal(dup.estado, 409);
  assert.match(dup.cuerpo.error.mensaje, /folio/);
  const monto = await admin.post('/pagos/efectivo', {
    clienteId: clienteB,
    boletaIds: [bolB[4].id],
    montoClp: 10000,
    folioRecibo: 'R-0003',
  });
  assert.equal(monto.estado, 400);
  const ajena = await admin.post('/pagos/efectivo', {
    clienteId: clienteB,
    boletaIds: [bolA[5].id],
    montoClp: 19990,
    folioRecibo: 'R-0004',
  });
  assert.equal(ajena.estado, 404);
});

test('Boletas por cliente: administrador y técnico pueden consultarlas para registrar un cobro', async () => {
  const r = await tecnico.get(`/boletas?clienteId=${clienteB}&estado=pendiente`);
  assert.equal(r.estado, 200);
  assert.ok(r.cuerpo.boletas.every((b) => b.estado === 'pendiente' && /^CNX-/.test(b.codigo)));
  assert.equal((await cliB.get(`/boletas?clienteId=${clienteB}`)).estado, 403);
  assert.equal((await admin.get('/boletas')).estado, 400);
});

// ---------------------------------------------------------------- Anular

test('Anular: un pago aprobado se anula con motivo y la boleta vuelve a quedar por cobrar', async () => {
  const pagado = await admin.post('/pagos/efectivo', {
    clienteId: clienteA,
    boletaIds: [bolA[4].id],
    montoClp: 19990,
    folioRecibo: 'R-0010',
  });
  assert.equal(await estadoBoleta(bolA[4].id), 'pagada');
  const id = pagado.cuerpo.pago.id;
  assert.equal((await admin.post(`/pagos/${id}/anular`, {})).estado, 400);
  const r = await admin.post(`/pagos/${id}/anular`, { motivo: 'Se registró en el cliente equivocado.' });
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.pago.estado, 'anulado');
  assert.equal(await estadoBoleta(bolA[4].id), 'vencida', 'el vencimiento ya pasó');
  // El pago anulado no se puede volver a aprobar y el folio del recibo sigue usado.
  assert.equal((await admin.post(`/pagos/${id}/aprobar`)).estado, 409);
  const otra = await admin.post('/pagos/efectivo', {
    clienteId: clienteA,
    boletaIds: [bolA[4].id],
    montoClp: 19990,
    folioRecibo: 'R-0010',
  });
  assert.equal(otra.estado, 409);
});

// ---------------------------------------------------------------- Fraude

test('Fraude: se marca con motivo, se corta el servicio y se recomienda enviar un técnico', async () => {
  const rep = await reportar(cliB, [bolB[4]]);
  assert.equal(rep.estado, 201);
  const id = rep.cuerpo.pago.id;
  assert.equal((await admin.post(`/pagos/${id}/fraude`, {})).estado, 400);
  assert.equal((await cliB.post(`/pagos/${id}/fraude`, { motivo: 'No corresponde.' })).estado, 403);
  const r = await admin.post(`/pagos/${id}/fraude`, { motivo: 'El comprobante no existe en el banco.' });
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.pago.estado, 'fraude');
  assert.equal(r.cuerpo.servicioCortado, true);
  assert.equal(r.cuerpo.visitaTecnicaRecomendada, true);
  const {
    rows: [c],
  } = await pool.query('SELECT estado_servicio, estado_cambiado_por FROM clientes WHERE id = $1', [clienteB]);
  assert.equal(c.estado_servicio, 'cortado');
  assert.equal(c.estado_cambiado_por, adminId);
  assert.equal(await estadoBoleta(bolB[4].id), 'pendiente');
  const { rows } = await pool.query(`SELECT accion FROM auditoria WHERE entidad_id IN ($1, $2) ORDER BY id`, [id, clienteB]);
  assert.ok(rows.some((a) => a.accion === 'pago.fraude'));
  assert.ok(rows.some((a) => a.accion === 'cliente.cambiar_estado'));
  // Un pago por fraude es final y su número de operación no se puede usar otra vez.
  assert.equal((await admin.post(`/pagos/${id}/aprobar`)).estado, 409);
});

test('Fraude: no aplica a pagos en efectivo', async () => {
  const efectivo = await tecnico.post('/pagos/efectivo', {
    clienteId: clienteA,
    boletaIds: [bolA[5].id],
    montoClp: 19990,
    folioRecibo: 'R-0020',
  });
  const r = await admin.post(`/pagos/${efectivo.cuerpo.pago.id}/fraude`, { motivo: 'Prueba de fraude en efectivo.' });
  assert.equal(r.estado, 409);
});

// ---------------------------------------------------------------- Reactivación y comprobantes

test('Aprobar el pago de un cliente cortado sin deuda sugiere reactivar el servicio', async () => {
  await pool.query(`UPDATE clientes SET estado_servicio = 'cortado' WHERE id = $1`, [clienteD]);
  const rep = await reportar(cliD, bolD);
  assert.equal(rep.estado, 201);
  const r = await admin.post(`/pagos/${rep.cuerpo.pago.id}/aprobar`);
  assert.equal(r.cuerpo.sugerirReactivar, true);
});

test('Comprobante: lo ve el administrador y el cliente dueño, nadie más', async () => {
  const original = archivo('application/pdf');
  const rep = await reportar(cliA, [bolA[2]], { comprobanteId: await subirComprobante(cliA, original, 'application/pdf') });
  assert.equal(rep.estado, 201, JSON.stringify(rep.cuerpo));
  const pagoId = rep.cuerpo.pago.id;
  const vista = await admin.descargar(`/pagos/${pagoId}/comprobante`);
  assert.equal(vista.estado, 200);
  assert.equal(vista.tipo, 'application/pdf');
  assert.deepEqual(vista.bytes, original);
  assert.equal((await cliA.descargar(`/pagos/${pagoId}/comprobante`)).estado, 200);
  assert.equal((await cliB.descargar(`/pagos/${pagoId}/comprobante`)).estado, 403);
  assert.equal((await tecnico.descargar(`/pagos/${pagoId}/comprobante`)).estado, 403);
});

test('Resumen: el administrador ve cuántos pagos faltan por validar', async () => {
  const r = await admin.get('/resumen');
  assert.equal(typeof r.cuerpo.indicadores.pagosPorValidar, 'number');
});

// ---------------------------------------------------------------- Reglas en la base de datos

test('BD: las transiciones de estado inválidas se rechazan', async () => {
  const {
    rows: [p],
  } = await pool.query(`SELECT id FROM pagos WHERE estado = 'rechazado' LIMIT 1`);
  await assert.rejects(
    pool.query(`UPDATE pagos SET estado = 'aprobado', revisado_por = $2, revisado_en = now() WHERE id = $1`, [p.id, adminId]),
    /Transición de pago no permitida/,
  );
  const {
    rows: [a],
  } = await pool.query(`SELECT id FROM pagos WHERE estado = 'aprobado' LIMIT 1`);
  await assert.rejects(pool.query(`UPDATE pagos SET estado = 'en_revision' WHERE id = $1`, [a.id]), /Transición de pago no permitida/);
});

test('BD: rechazar, anular o marcar fraude sin motivo falla', async () => {
  const {
    rows: [p],
  } = await pool.query(`SELECT id FROM pagos WHERE estado IN ('en_revision', 'por_rendir') LIMIT 1`);
  assert.ok(p, 'debe haber un pago pendiente de revisión');
  await assert.rejects(
    pool.query(`UPDATE pagos SET estado = 'rechazado', revisado_por = $2, revisado_en = now() WHERE id = $1`, [p.id, adminId]),
    /pagos_motivo_obligatorio/,
  );
  await assert.rejects(
    pool.query(`UPDATE pagos SET estado = 'rechazado', motivo = '   ', revisado_por = $2, revisado_en = now() WHERE id = $1`, [
      p.id,
      adminId,
    ]),
    /pagos_motivo_obligatorio/,
  );
});

test('BD: una boleta no puede tener dos pagos vigentes', async () => {
  const {
    rows: [pb],
  } = await pool.query(`SELECT boleta_id, monto_clp FROM pago_boletas WHERE vigente LIMIT 1`);
  const {
    rows: [pago],
  } = await pool.query(
    `INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, folio_recibo, registrado_por, revisado_por, revisado_en)
     VALUES ($1, 'efectivo', 'aprobado', $2, current_date, 'R-BD-1', $3, $3, now()) RETURNING id`,
    [clienteA, pb.monto_clp, adminId],
  );
  await assert.rejects(
    pool.query('INSERT INTO pago_boletas (pago_id, boleta_id, monto_clp) VALUES ($1, $2, $3)', [pago.id, pb.boleta_id, pb.monto_clp]),
    /uq_boleta_pago_vigente/,
  );
});

test('BD: una transferencia sin comprobante o un efectivo sin folio no se pueden guardar', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, registrado_por)
     VALUES ($1, 'transferencia', 'en_revision', 1000, current_date, 'X1', 'Banco', $2)`,
      [clienteA, adminId],
    ),
    /pagos_datos_transferencia/,
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, registrado_por)
     VALUES ($1, 'efectivo', 'por_rendir', 1000, current_date, $2)`,
      [clienteA, adminId],
    ),
    /pagos_datos_efectivo/,
  );
});
