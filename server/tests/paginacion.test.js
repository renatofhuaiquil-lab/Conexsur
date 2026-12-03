import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db/pool.js';
import { metadatos, desplazamiento } from '../src/utilidades/paginacion.js';
import { prepararBd, crearUsuario, iniciarServidor, crearCliente } from './ayudas.js';

let srv, admin;

/** RUT válido (módulo 11) a partir de un número base. */
function rutValido(n) {
  let suma = 0;
  let m = 2;
  for (const d of String(n).split('').reverse()) {
    suma += Number(d) * m;
    m = m === 7 ? 2 : m + 1;
  }
  const dv = 11 - (suma % 11);
  return `${n}-${dv === 11 ? '0' : dv === 10 ? 'K' : dv}`;
}

before(async () => {
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  srv = await iniciarServidor();
  admin = crearCliente(srv.base);
  await admin.post('/auth/login', { correo: 'admin@x.cl', clave: 'Clave1234!' });
  for (let i = 0; i < 25; i += 1) {
    const r = await admin.post('/clientes', {
      rut: rutValido(10_000_000 + i),
      nombre: `Cliente ${String(i).padStart(2, '0')}`,
      direccion: 'Calle 1',
      comuna: 'Puerto Montt',
    });
    assert.equal(r.estado, 201);
  }
});
after(async () => {
  await srv.cerrar();
  await pool.end();
});

test('RNF-11: metadatos y desplazamiento de la paginación', () => {
  assert.deepEqual(metadatos(25, { pagina: 1, porPagina: 20 }), { pagina: 1, porPagina: 20, total: 25, paginas: 2 });
  assert.deepEqual(metadatos(0, { pagina: 1, porPagina: 20 }), { pagina: 1, porPagina: 20, total: 0, paginas: 1 });
  assert.equal(desplazamiento({ pagina: 3, porPagina: 20 }), 40);
});

test('RNF-11: el listado de clientes se entrega por páginas de 20', async () => {
  const p1 = await admin.get('/clientes');
  assert.equal(p1.estado, 200);
  assert.equal(p1.cuerpo.clientes.length, 20);
  assert.deepEqual(p1.cuerpo.paginacion, { pagina: 1, porPagina: 20, total: 25, paginas: 2 });
  const p2 = await admin.get('/clientes?pagina=2');
  assert.equal(p2.cuerpo.clientes.length, 5);
  const ids = new Set([...p1.cuerpo.clientes, ...p2.cuerpo.clientes].map((c) => c.id));
  assert.equal(ids.size, 25, 'las páginas no repiten ni omiten clientes');
});

test('RNF-11: el tamaño de página se puede ajustar hasta 100', async () => {
  const r = await admin.get('/clientes?porPagina=10&pagina=3');
  assert.equal(r.cuerpo.clientes.length, 5);
  assert.equal(r.cuerpo.paginacion.paginas, 3);
  const todos = await admin.get('/clientes?porPagina=100');
  assert.equal(todos.cuerpo.clientes.length, 25);
});

test('RNF-11: rechaza parámetros de página inválidos con 400', async () => {
  for (const q of ['pagina=0', 'pagina=-1', 'pagina=abc', 'porPagina=101', 'porPagina=0', 'pagina=1.5']) {
    assert.equal((await admin.get(`/clientes?${q}`)).estado, 400, q);
  }
});

test('RNF-11: el listado de pagos también entrega metadatos de paginación', async () => {
  const r = await admin.get('/pagos?porPagina=5');
  assert.equal(r.estado, 200);
  assert.deepEqual(r.cuerpo.paginacion, { pagina: 1, porPagina: 5, total: 0, paginas: 1 });
  assert.deepEqual(r.cuerpo.pagos, []);
});
