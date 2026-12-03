// Verificación de concurrencia: lanza solicitudes simultáneas contra la API y comprueba que la base de datos
// deje pasar solo una. No forma parte de `npm test` (su nombre no termina en .test.js).
// Uso, desde la carpeta server:  node --env-file=.env.test tests/verificacion/concurrencia.js
// ATENCIÓN: usa la base de pruebas (borra sus datos). Nunca apuntarla a la base de desarrollo.
import assert from 'node:assert/strict';
import { pool } from '../../src/db/pool.js';
import { prepararBd, crearUsuario, iniciarServidor, crearCliente } from '../ayudas.js';

const CLAVE = 'Clave1234!';
const resultados = [];
let srv;

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
const fechaHabil = () => {
  const d = new Date(Date.now() + 3 * 86_400_000);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const contar = (respuestas) => respuestas.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});

async function entrar(correo) {
  const c = crearCliente(srv.base);
  assert.equal((await c.post('/auth/login', { correo, clave: CLAVE })).estado, 200);
  return c;
}

async function nuevoCliente(correo, rut, planId = null) {
  const usuarioId = await crearUsuario(correo, 'cliente');
  const { rows } = await pool.query(
    `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna, plan_id) VALUES ($1,$2,$3,'Calle 1','Osorno',$4) RETURNING id`,
    [usuarioId, rut, `Cliente ${correo}`, planId],
  );
  return { id: rows[0].id, sesion: await entrar(correo) };
}

async function experimento(nombre, esperado, fn) {
  const t0 = Date.now();
  const { respuestas, comprobacion } = await fn();
  const obtenido = contar(respuestas);
  assert.deepEqual(obtenido, esperado, `${nombre}: respuestas ${JSON.stringify(obtenido)}`);
  await comprobacion();
  resultados.push({ nombre, esperado, obtenido, ms: Date.now() - t0 });
  console.log(`OK  ${nombre}\n    respuestas: ${JSON.stringify(obtenido)}  (${Date.now() - t0} ms)`);
}

try {
  console.log('Verificación de concurrencia (base de pruebas)\n');

  // 1. Seis clientes piden a la vez la única franja libre de un único técnico.
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  await crearUsuario('tec1@x.cl', 'tecnico');
  srv = await iniciarServidor();
  const fecha = fechaHabil();
  const clientes = [];
  for (let i = 1; i <= 6; i++) clientes.push(await nuevoCliente(`c${i}@x.cl`, `1000000${i}-${[9, 7, 5, 3, 1, 'K'][i - 1]}`));
  await experimento('1. Seis clientes reservan a la vez la última franja de un técnico', { 201: 1, 409: 5 }, async () => ({
    respuestas: await Promise.all(
      clientes.map((c) => c.sesion.post('/visitas', { tipo: 'soporte', motivo: 'Sin señal desde ayer', fecha, hora: '10:00' })),
    ),
    comprobacion: async () => {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM visitas WHERE (inicio AT TIME ZONE 'America/Santiago')::date = $1`,
        [fecha],
      );
      assert.equal(rows[0].n, 1, 'debe existir exactamente una visita en la franja');
    },
  }));

  // 2. El administrador confirma a la vez dos visitas del mismo horario con el mismo técnico.
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  const tec1 = await crearUsuario('tec1@x.cl', 'tecnico');
  await crearUsuario('tec2@x.cl', 'tecnico'); // dos técnicos: la franja admite dos solicitudes
  const admin = await entrar('admin@x.cl');
  const a = await nuevoCliente('a@x.cl', '11111111-1');
  const b = await nuevoCliente('b@x.cl', '22222222-2');
  const va = (await a.sesion.post('/visitas', { tipo: 'soporte', motivo: 'Sin señal desde ayer', fecha, hora: '11:00' })).cuerpo.visita;
  const vb = (await b.sesion.post('/visitas', { tipo: 'soporte', motivo: 'Sin señal desde ayer', fecha, hora: '11:00' })).cuerpo.visita;
  await experimento('2. Dos confirmaciones simultáneas con el mismo técnico y horario', { 200: 1, 409: 1 }, async () => ({
    respuestas: await Promise.all([va, vb].map((v) => admin.patch(`/visitas/${v.id}/confirmar`, { tecnicoId: tec1 }))),
    comprobacion: async () => {
      const { rows } = await pool.query(`SELECT estado, count(*)::int AS n FROM visitas WHERE tecnico_id = $1 GROUP BY estado`, [tec1]);
      assert.deepEqual(rows, [{ estado: 'confirmada', n: 1 }], 'el técnico debe tener una sola visita confirmada');
    },
  }));

  // 3. Un cliente envía a la vez dos transferencias distintas por la misma boleta.
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  const {
    rows: [plan],
  } = await pool.query(`INSERT INTO planes (nombre, velocidad_mbps, precio_clp) VALUES ('Plan de concurrencia', 600, 19990)
     ON CONFLICT (nombre) DO UPDATE SET precio_clp = 19990 RETURNING id`);
  const p = await nuevoCliente('p@x.cl', '33333333-3', plan.id);
  const admin3 = await entrar('admin@x.cl');
  await admin3.post('/boletas/generar', { periodo: hoy.slice(0, 7) });
  const boleta = (await pool.query('SELECT id, monto_clp FROM boletas WHERE cliente_id = $1', [p.id])).rows[0];
  const subir = async (n) =>
    (await p.sesion.subir('/pagos/comprobantes', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, n]))).cuerpo.comprobante.id;
  const comp = [await subir(1), await subir(2)];
  await experimento('3. Dos transferencias simultáneas por la misma boleta', { 201: 1, 409: 1 }, async () => ({
    respuestas: await Promise.all(
      comp.map((comprobanteId, i) =>
        p.sesion.post('/pagos/transferencia', {
          boletaIds: [boleta.id],
          montoClp: boleta.monto_clp,
          nroOperacion: `CONC-${i + 1}`,
          bancoOrigen: 'Banco Estado',
          fechaPago: hoy,
          comprobanteId,
        }),
      ),
    ),
    comprobacion: async () => {
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM pago_boletas WHERE boleta_id = $1 AND vigente', [boleta.id]);
      assert.equal(rows[0].n, 1, 'la boleta debe tener un solo pago vigente');
    },
  }));

  // 4. El administrador aprueba a la vez el mismo pago dos veces.
  const pago = (await pool.query('SELECT id FROM pagos WHERE cliente_id = $1', [p.id])).rows[0];
  await experimento('4. Dos aprobaciones simultáneas del mismo pago', { 200: 1, 409: 1 }, async () => ({
    respuestas: await Promise.all([admin3.post(`/pagos/${pago.id}/aprobar`), admin3.post(`/pagos/${pago.id}/aprobar`)]),
    comprobacion: async () => {
      const { rows: au } = await pool.query(`SELECT count(*)::int AS n FROM auditoria WHERE accion = 'pago.aprobar' AND entidad_id = $1`, [
        pago.id,
      ]);
      assert.equal(au[0].n, 1, 'la aprobación debe quedar registrada una sola vez');
      const { rows: bo } = await pool.query('SELECT estado FROM boletas WHERE id = $1', [boleta.id]);
      assert.equal(bo[0].estado, 'pagada');
    },
  }));

  console.log(`\n${resultados.length} de 4 experimentos de concurrencia aprobados.`);
} catch (error) {
  console.error('\nFALLÓ:', error.message);
  process.exitCode = 1;
} finally {
  if (srv) await srv.cerrar();
  await pool.end();
}
