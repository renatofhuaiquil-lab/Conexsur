import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db/pool.js';
import { prepararBd, crearUsuario, iniciarServidor, crearCliente } from './ayudas.js';

let srv, admin, tecnico, tecnico2, cliente, cliente2, tecnicoId, clienteId;

/**
 * Inserta una visita directamente en la base para controlar la hora. `cuando` puede ser 'pasada' (ya terminó),
 * 'futura', o 'iniciada' (comenzó hace 30 minutos). Cada visita usa una franja distinta para no chocar con la
 * restricción de cruce de horario del técnico.
 */
let contador = 0;
async function crearVisita({ cliente: cid = clienteId, tecnico: tid = tecnicoId, estado = 'confirmada', cuando }) {
  contador += 1;
  const desplazamiento = { pasada: `-${10 + 3 * contador} hours`, futura: `${24 + 3 * contador} hours`, iniciada: '-30 minutes' }[cuando];
  const { rows } = await pool.query(
    `INSERT INTO visitas (cliente_id, tecnico_id, tipo, motivo, inicio, fin, estado)
     VALUES ($1, $2, 'soporte', 'Sin señal desde ayer', now() + $3::interval, now() + $3::interval + interval '60 minutes', $4) RETURNING id`,
    [cid, estado === 'solicitada' ? null : tid, desplazamiento, estado],
  );
  return rows[0].id;
}
const iniciar = async (correo) => {
  const c = crearCliente(srv.base);
  await c.post('/auth/login', { correo, clave: 'Clave1234!' });
  return c;
};

before(async () => {
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  tecnicoId = await crearUsuario('tec1@x.cl', 'tecnico');
  await crearUsuario('tec2@x.cl', 'tecnico');
  const u1 = await crearUsuario('cli@x.cl', 'cliente');
  const u2 = await crearUsuario('cli2@x.cl', 'cliente');
  clienteId = (
    await pool.query(
      `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna) VALUES ($1, '12345678-5', 'Camila Rojas', 'Calle 1', 'Osorno') RETURNING id`,
      [u1],
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna) VALUES ($1, '23456789-1', 'Jorge Alarcón', 'Calle 2', 'Osorno')`,
    [u2],
  );
  srv = await iniciarServidor();
  [admin, tecnico, tecnico2, cliente, cliente2] = await Promise.all(
    ['admin@x.cl', 'tec1@x.cl', 'tec2@x.cl', 'cli@x.cl', 'cli2@x.cl'].map(iniciar),
  );
});
after(async () => {
  await srv.cerrar();
  await pool.end();
});

test('M-01: el técnico asignado registra una visita ya iniciada como realizada, con su nota', async () => {
  const id = await crearVisita({ cuando: 'pasada' });
  const r = await tecnico.patch(`/visitas/${id}/realizar`, { nota: 'Se reemplazó el conector y se verificó la señal.' });
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.visita.estado, 'realizada');
  assert.equal(r.cuerpo.visita.notaTecnico, 'Se reemplazó el conector y se verificó la señal.');
  const { rows } = await pool.query(`SELECT realizada_en FROM visitas WHERE id = $1`, [id]);
  assert.ok(rows[0].realizada_en);
  const auditoria = await pool.query(`SELECT 1 FROM auditoria WHERE accion = 'visita.realizar' AND entidad_id = $1`, [id]);
  assert.equal(auditoria.rowCount, 1);
});

test('M-01: la nota es obligatoria y debe tener al menos 5 caracteres', async () => {
  const id = await crearVisita({ cuando: 'pasada' });
  assert.equal((await tecnico.patch(`/visitas/${id}/realizar`, { nota: 'ok' })).estado, 400);
  assert.equal((await tecnico.patch(`/visitas/${id}/realizar`, {})).estado, 400);
  assert.equal((await tecnico.patch(`/visitas/${id}/realizar`, { nota: 'Trabajo completado.' })).estado, 200);
});

test('M-01: no se puede registrar una visita que aún no comienza', async () => {
  const id = await crearVisita({ cuando: 'futura' });
  const r = await tecnico.patch(`/visitas/${id}/realizar`, { nota: 'Trabajo completado.' });
  assert.equal(r.estado, 409);
  const { rows } = await pool.query(`SELECT estado FROM visitas WHERE id = $1`, [id]);
  assert.equal(rows[0].estado, 'confirmada');
});

test('M-01: solo el técnico asignado puede registrarla; otro técnico, el cliente y el administrador no', async () => {
  const id = await crearVisita({ cuando: 'pasada' });
  const cuerpo = { nota: 'Trabajo completado.' };
  assert.equal((await tecnico2.patch(`/visitas/${id}/realizar`, cuerpo)).estado, 403);
  assert.equal((await cliente.patch(`/visitas/${id}/realizar`, cuerpo)).estado, 403);
  assert.equal((await admin.patch(`/visitas/${id}/realizar`, cuerpo)).estado, 403);
  assert.equal((await crearCliente(srv.base).patch(`/visitas/${id}/realizar`, cuerpo)).estado, 401);
});

test('M-01: una visita realizada o cancelada no se puede registrar de nuevo', async () => {
  const hecha = await crearVisita({ cuando: 'pasada' });
  assert.equal((await tecnico.patch(`/visitas/${hecha}/realizar`, { nota: 'Trabajo completado.' })).estado, 200);
  assert.equal((await tecnico.patch(`/visitas/${hecha}/realizar`, { nota: 'Otra nota distinta.' })).estado, 409);
  const cancelada = await crearVisita({ cuando: 'pasada', estado: 'cancelada' });
  assert.equal((await tecnico.patch(`/visitas/${cancelada}/realizar`, { nota: 'Trabajo completado.' })).estado, 409);
});

test('M-02: el cliente cancela su visita: deja de aparecer en su lista y libera el horario', async () => {
  const id = await crearVisita({ cuando: 'futura' });
  const antes = (await cliente.get('/visitas/mias')).cuerpo.visitas.map((v) => v.id);
  assert.ok(antes.includes(id));
  const r = await cliente.patch(`/visitas/${id}/cancelar`);
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.visita.estado, 'cancelada');
  assert.ok(!(await cliente.get('/visitas/mias')).cuerpo.visitas.some((v) => v.id === id));
  const { rows } = await pool.query(`SELECT cancelada_en, cancelada_por FROM visitas WHERE id = $1`, [id]);
  assert.ok(rows[0].cancelada_en);
  assert.ok(rows[0].cancelada_por);
});

test('M-02: el cliente cancela también una solicitud pendiente', async () => {
  const id = await crearVisita({ cuando: 'futura', estado: 'solicitada' });
  assert.equal((await cliente.patch(`/visitas/${id}/cancelar`)).estado, 200);
});

test('M-02: el cliente no puede cancelar la visita de otro cliente ni una que ya comenzó', async () => {
  const ajena = await crearVisita({ cuando: 'futura' });
  assert.equal((await cliente2.patch(`/visitas/${ajena}/cancelar`)).estado, 404);
  const iniciada = await crearVisita({ cuando: 'iniciada' });
  assert.equal((await cliente.patch(`/visitas/${iniciada}/cancelar`)).estado, 409);
});

test('M-02: el administrador cancela una visita vigente; el técnico no puede cancelar', async () => {
  const id = await crearVisita({ cuando: 'futura' });
  assert.equal((await tecnico.patch(`/visitas/${id}/cancelar`)).estado, 403);
  assert.equal((await admin.patch(`/visitas/${id}/cancelar`)).estado, 200);
  const auditoria = await pool.query(`SELECT detalle FROM auditoria WHERE accion = 'visita.cancelar' AND entidad_id = $1`, [id]);
  assert.equal(auditoria.rows[0].detalle.rol, 'administrador');
});

test('M-02: una visita cancelada o realizada no se puede cancelar', async () => {
  const cancelada = await crearVisita({ cuando: 'futura' });
  assert.equal((await admin.patch(`/visitas/${cancelada}/cancelar`)).estado, 200);
  assert.equal((await admin.patch(`/visitas/${cancelada}/cancelar`)).estado, 409);
  const realizada = await crearVisita({ cuando: 'pasada', estado: 'realizada' });
  assert.equal((await admin.patch(`/visitas/${realizada}/cancelar`)).estado, 409);
});

test('M-02: cancelar una visita que no existe devuelve 404 y un identificador inválido, 400', async () => {
  assert.equal((await admin.patch('/visitas/00000000-0000-4000-8000-000000000000/cancelar')).estado, 404);
  assert.equal((await admin.patch('/visitas/abc/cancelar')).estado, 400);
});

test('BD: las transiciones inválidas de una visita y una nota demasiado corta se rechazan', async () => {
  const realizada = await crearVisita({ cuando: 'pasada', estado: 'realizada' });
  await assert.rejects(pool.query(`UPDATE visitas SET estado = 'confirmada' WHERE id = $1`, [realizada]), { code: '23514' });
  const cancelada = await crearVisita({ cuando: 'futura', estado: 'cancelada' });
  await assert.rejects(pool.query(`UPDATE visitas SET estado = 'confirmada' WHERE id = $1`, [cancelada]), { code: '23514' });
  const solicitada = await crearVisita({ cuando: 'futura', estado: 'solicitada' });
  await assert.rejects(pool.query(`UPDATE visitas SET estado = 'realizada' WHERE id = $1`, [solicitada]), { code: '23514' });
  const confirmada = await crearVisita({ cuando: 'pasada' });
  await assert.rejects(pool.query(`UPDATE visitas SET nota_tecnico = 'ok' WHERE id = $1`, [confirmada]), { code: '23514' });
  await assert.rejects(pool.query(`UPDATE visitas SET realizada_en = now() WHERE id = $1`, [confirmada]), { code: '23514' });
});
