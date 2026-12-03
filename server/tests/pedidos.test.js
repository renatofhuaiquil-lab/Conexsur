import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db/pool.js';
import { prepararBd, crearUsuario, iniciarServidor, crearCliente } from './ayudas.js';

let srv, admin, tecnico, cliente, cliente2;
let router, extensor, antena, retirado; // productos del catálogo de prueba

const iniciar = async (correo) => {
  const c = crearCliente(srv.base);
  await c.post('/auth/login', { correo, clave: 'Clave1234!' });
  return c;
};
const producto = (extra = {}) => ({
  nombre: 'Producto de prueba',
  descripcion: 'Descripción de prueba',
  tipo: 'equipo',
  precioClp: 10000,
  ...extra,
});
const pedir = (c, items, extra = {}) => c.post('/pedidos', { items, ...extra });

before(async () => {
  await prepararBd();
  await crearUsuario('admin@x.cl', 'administrador');
  await crearUsuario('tec@x.cl', 'tecnico');
  const u1 = await crearUsuario('cli@x.cl', 'cliente');
  const u2 = await crearUsuario('cli2@x.cl', 'cliente');
  await pool.query(
    `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna) VALUES ($1, '12345678-5', 'Camila Rojas', 'Av. Angelmó 1520', 'Puerto Montt')`,
    [u1],
  );
  await pool.query(
    `INSERT INTO clientes (usuario_id, rut, nombre, direccion, comuna) VALUES ($1, '23456789-1', 'Jorge Alarcón', 'Los Notros 342', 'Osorno')`,
    [u2],
  );
  srv = await iniciarServidor();
  [admin, tecnico, cliente, cliente2] = await Promise.all(['admin@x.cl', 'tec@x.cl', 'cli@x.cl', 'cli2@x.cl'].map(iniciar));
});
after(async () => {
  await srv.cerrar();
  await pool.end();
});

test('Catálogo: el administrador crea productos y el cliente solo ve los activos con su precio final', async () => {
  const r1 = await admin.post(
    '/productos',
    producto({ nombre: 'Router Wi-Fi 6', precioClp: 39990, precioPromocionClp: 34990, promocionTexto: 'Promoción de diciembre' }),
  );
  assert.equal(r1.estado, 201);
  router = r1.cuerpo.producto;
  assert.equal(router.precioFinalClp, 34990);
  assert.equal(router.activo, true);
  extensor = (await admin.post('/productos', producto({ nombre: 'Extensor de señal', precioClp: 24990 }))).cuerpo.producto;
  antena = (await admin.post('/productos', producto({ nombre: 'Cambio a Fibra 940', tipo: 'servicio', precioClp: 24990 }))).cuerpo.producto;
  retirado = (await admin.post('/productos', producto({ nombre: 'Antena descontinuada', precioClp: 50000, activo: false }))).cuerpo
    .producto;

  const visto = await cliente.get('/productos');
  assert.equal(visto.estado, 200);
  const nombres = visto.cuerpo.productos.map((p) => p.nombre);
  assert.deepEqual([...nombres].sort(), ['Cambio a Fibra 940', 'Extensor de señal', 'Router Wi-Fi 6']);
  assert.equal(visto.cuerpo.productos[0].tipo, 'servicio'); // los servicios aparecen primero
  const todos = await admin.get('/productos');
  assert.equal(todos.cuerpo.productos.length, 4);
});

test('Catálogo: solo el administrador modifica; el técnico no ve el catálogo', async () => {
  assert.equal((await cliente.post('/productos', producto({ nombre: 'Intento de cliente' }))).estado, 403);
  assert.equal((await tecnico.post('/productos', producto({ nombre: 'Intento de técnico' }))).estado, 403);
  assert.equal((await cliente.patch(`/productos/${router.id}`, { precioClp: 1 })).estado, 403);
  assert.equal((await tecnico.get('/productos')).estado, 403);
  assert.equal((await crearCliente(srv.base).get('/productos')).estado, 401);
});

test('Catálogo: rechaza promociones inválidas, precios inválidos y nombres repetidos', async () => {
  const mal = (cuerpo) => admin.post('/productos', producto({ nombre: 'Producto inválido', ...cuerpo }));
  assert.equal((await mal({ precioPromocionClp: 12000, promocionTexto: 'Mayor al precio normal' })).estado, 400);
  assert.equal((await mal({ precioPromocionClp: 5000 })).estado, 400); // promoción sin texto
  assert.equal((await mal({ promocionTexto: 'Texto sin precio' })).estado, 400);
  assert.equal((await mal({ precioClp: 0 })).estado, 400);
  assert.equal((await mal({ precioClp: 99.5 })).estado, 400);
  assert.equal((await mal({ tipo: 'otro' })).estado, 400);
  assert.equal((await mal({ nombre: 'ab' })).estado, 400);
  assert.equal((await admin.post('/productos', producto({ nombre: 'Router Wi-Fi 6' }))).estado, 409);
});

test('Catálogo: se edita el precio, se quita la promoción y se desactiva un producto', async () => {
  const sinPromo = await admin.patch(`/productos/${router.id}`, { precioPromocionClp: null });
  assert.equal(sinPromo.estado, 200);
  assert.equal(sinPromo.cuerpo.producto.precioPromocionClp, null);
  assert.equal(sinPromo.cuerpo.producto.promocionTexto, null);
  assert.equal(sinPromo.cuerpo.producto.precioFinalClp, 39990);
  const conPromo = await admin.patch(`/productos/${router.id}`, { precioPromocionClp: 34990, promocionTexto: 'Promoción de diciembre' });
  assert.equal(conPromo.cuerpo.producto.precioFinalClp, 34990);
  assert.equal((await admin.patch(`/productos/${router.id}`, { precioPromocionClp: 50000 })).estado, 400);
  assert.equal((await admin.patch(`/productos/${router.id}`, {})).estado, 400);
  assert.equal((await admin.patch('/productos/00000000-0000-4000-8000-000000000000', { precioClp: 100 })).estado, 404);
  const auditoria = await pool.query(`SELECT 1 FROM auditoria WHERE accion = 'producto.editar' AND entidad_id = $1`, [router.id]);
  assert.ok(auditoria.rowCount >= 2);
});

let pedido1;
test('Pedido: el cliente pide productos; queda Solicitado con código, dirección de entrega y total con promoción', async () => {
  const r = await pedir(
    cliente,
    [
      { productoId: router.id, cantidad: 1 },
      { productoId: extensor.id, cantidad: 2 },
    ],
    { comentario: 'Entregar por la tarde' },
  );
  assert.equal(r.estado, 201);
  pedido1 = r.cuerpo.pedido;
  assert.equal(pedido1.estado, 'solicitado');
  assert.match(pedido1.codigo, /^PD-\d{5}$/);
  assert.equal(pedido1.totalClp, 34990 + 2 * 24990);
  assert.equal(pedido1.direccionEntrega, 'Av. Angelmó 1520, Puerto Montt');
  assert.equal(pedido1.comentario, 'Entregar por la tarde');
  assert.equal(pedido1.items.length, 2);
  assert.equal(pedido1.clienteNombre, 'Camila Rojas');
});

test('Pedido: el precio y el nombre quedan copiados; cambiar el catálogo después no altera el pedido', async () => {
  await admin.patch(`/productos/${router.id}`, { precioClp: 99990, precioPromocionClp: null, nombre: 'Router renombrado' });
  const mios = (await cliente.get('/pedidos/mios')).cuerpo.pedidos.find((p) => p.id === pedido1.id);
  assert.equal(mios.totalClp, 34990 + 2 * 24990);
  const linea = mios.items.find((i) => i.productoId === router.id);
  assert.equal(linea.nombre, 'Router Wi-Fi 6');
  assert.equal(linea.precioUnitarioClp, 34990);
  await admin.patch(`/productos/${router.id}`, {
    precioClp: 39990,
    nombre: 'Router Wi-Fi 6',
    precioPromocionClp: 34990,
    promocionTexto: 'Promoción de diciembre',
  });
});

test('Pedido: rechaza pedidos vacíos, productos repetidos, cantidades fuera de rango y productos inexistentes o inactivos', async () => {
  assert.equal((await pedir(cliente, [])).estado, 400);
  assert.equal(
    (
      await pedir(cliente, [
        { productoId: router.id, cantidad: 1 },
        { productoId: router.id, cantidad: 2 },
      ])
    ).estado,
    400,
  );
  assert.equal((await pedir(cliente, [{ productoId: router.id, cantidad: 0 }])).estado, 400);
  assert.equal((await pedir(cliente, [{ productoId: router.id, cantidad: 6 }])).estado, 400);
  assert.equal((await pedir(cliente, [{ productoId: router.id, cantidad: 1.5 }])).estado, 400);
  assert.equal((await pedir(cliente, [{ productoId: 'abc', cantidad: 1 }])).estado, 400);
  assert.equal((await pedir(cliente, [{ productoId: '00000000-0000-4000-8000-000000000000', cantidad: 1 }])).estado, 409);
  assert.equal((await pedir(cliente, [{ productoId: retirado.id, cantidad: 1 }])).estado, 409);
  assert.equal((await pedir(cliente, [{ productoId: router.id, cantidad: 1 }], { comentario: 'x'.repeat(301) })).estado, 400);
});

test('Pedido: solo el cliente pide, y cada cliente ve únicamente los suyos', async () => {
  assert.equal((await pedir(admin, [{ productoId: router.id, cantidad: 1 }])).estado, 403);
  assert.equal((await pedir(tecnico, [{ productoId: router.id, cantidad: 1 }])).estado, 403);
  assert.equal((await pedir(crearCliente(srv.base), [{ productoId: router.id, cantidad: 1 }])).estado, 401);
  const ajeno = (await pedir(cliente2, [{ productoId: antena.id, cantidad: 1 }])).cuerpo.pedido;
  const mios = (await cliente.get('/pedidos/mios')).cuerpo.pedidos.map((p) => p.id);
  assert.ok(mios.includes(pedido1.id));
  assert.ok(!mios.includes(ajeno.id));
  const delOtro = (await cliente2.get('/pedidos/mios')).cuerpo.pedidos.map((p) => p.id);
  assert.deepEqual(delOtro, [ajeno.id]);
  assert.equal((await admin.get('/pedidos/mios')).estado, 403);
});

test('Pedido: un cliente no puede tener más de 5 pedidos esperando respuesta', async () => {
  await pool.query(`TRUNCATE pedido_items, pedidos RESTART IDENTITY CASCADE`);
  for (let i = 0; i < 5; i++) assert.equal((await pedir(cliente, [{ productoId: extensor.id, cantidad: 1 }])).estado, 201);
  const sexto = await pedir(cliente, [{ productoId: extensor.id, cantidad: 1 }]);
  assert.equal(sexto.estado, 409);
  const otro = await pedir(cliente2, [{ productoId: extensor.id, cantidad: 1 }]);
  assert.equal(otro.estado, 201);
});

test('Pedido: el cliente cancela mientras está Solicitado; confirmado ya no, y no puede cancelar el de otro', async () => {
  await pool.query(`TRUNCATE pedido_items, pedidos RESTART IDENTITY CASCADE`);
  const propio = (await pedir(cliente, [{ productoId: extensor.id, cantidad: 1 }])).cuerpo.pedido;
  const ajeno = (await pedir(cliente2, [{ productoId: extensor.id, cantidad: 1 }])).cuerpo.pedido;
  assert.equal((await cliente.patch(`/pedidos/${ajeno.id}/cancelar`)).estado, 404);
  const r = await cliente.patch(`/pedidos/${propio.id}/cancelar`);
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.pedido.estado, 'cancelado');
  assert.equal((await cliente.patch(`/pedidos/${propio.id}/cancelar`)).estado, 409);
  await admin.patch(`/pedidos/${ajeno.id}/estado`, { estado: 'confirmado' });
  assert.equal((await cliente2.patch(`/pedidos/${ajeno.id}/cancelar`)).estado, 409);
  assert.equal((await admin.patch(`/pedidos/${propio.id}/cancelar`)).estado, 403);
});

test('Administrador: lista los pedidos paginados con filtro por estado; los demás roles no pueden', async () => {
  const todos = await admin.get('/pedidos');
  assert.equal(todos.estado, 200);
  assert.equal(todos.cuerpo.paginacion.total, 2);
  assert.equal(todos.cuerpo.pedidos[0].clienteNombre.length > 0, true);
  const cancelados = await admin.get('/pedidos?estado=cancelado');
  assert.equal(cancelados.cuerpo.pedidos.length, 1);
  assert.equal(cancelados.cuerpo.paginacion.total, 1);
  const pagina = await admin.get('/pedidos?porPagina=1&pagina=2');
  assert.equal(pagina.cuerpo.pedidos.length, 1);
  assert.equal(pagina.cuerpo.paginacion.paginas, 2);
  assert.equal((await admin.get('/pedidos?estado=inventado')).estado, 400);
  assert.equal((await admin.get('/pedidos?porPagina=500')).estado, 400);
  assert.equal((await cliente.get('/pedidos')).estado, 403);
  assert.equal((await tecnico.get('/pedidos')).estado, 403);
});

test('Administrador: atiende un pedido de Solicitado a Entregado y cada paso queda con su fecha y su auditoría', async () => {
  const p = (await pedir(cliente, [{ productoId: antena.id, cantidad: 1 }])).cuerpo.pedido;
  const paso = async (estado, nota) => (await admin.patch(`/pedidos/${p.id}/estado`, { estado, nota })).cuerpo.pedido;
  const conf = await paso('confirmado');
  assert.equal(conf.estado, 'confirmado');
  assert.ok(conf.confirmadoEn);
  const desp = await paso('despachado', 'Sale con el técnico del jueves');
  assert.ok(desp.despachadoEn);
  assert.equal(desp.notaAdmin, 'Sale con el técnico del jueves');
  const entr = await paso('entregado');
  assert.ok(entr.entregadoEn);
  assert.equal(entr.notaAdmin, 'Sale con el técnico del jueves'); // la nota anterior se conserva
  const auditoria = await pool.query(
    `SELECT detalle FROM auditoria WHERE accion = 'pedido.cambiar_estado' AND entidad_id = $1 ORDER BY id`,
    [p.id],
  );
  assert.deepEqual(
    auditoria.rows.map((f) => f.detalle.a),
    ['confirmado', 'despachado', 'entregado'],
  );
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'cancelado', nota: 'Ya entregado' })).estado, 409);
});

test('Administrador: no puede saltarse pasos, cancelar exige motivo y los estados inválidos se rechazan', async () => {
  const p = (await pedir(cliente2, [{ productoId: antena.id, cantidad: 1 }])).cuerpo.pedido;
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'entregado' })).estado, 409);
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'despachado' })).estado, 409);
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'solicitado' })).estado, 400);
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'cancelado' })).estado, 400);
  assert.equal((await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'cancelado', nota: 'ab' })).estado, 400);
  const r = await admin.patch(`/pedidos/${p.id}/estado`, { estado: 'cancelado', nota: 'Sin stock del equipo' });
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.pedido.notaAdmin, 'Sin stock del equipo');
  assert.ok(r.cuerpo.pedido.canceladoEn);
  assert.equal((await admin.patch('/pedidos/00000000-0000-4000-8000-000000000000/estado', { estado: 'confirmado' })).estado, 404);
  assert.equal((await cliente.patch(`/pedidos/${p.id}/estado`, { estado: 'confirmado' })).estado, 403);
  assert.equal((await tecnico.patch(`/pedidos/${p.id}/estado`, { estado: 'confirmado' })).estado, 403);
});

test('Resumen: el administrador ve los pedidos nuevos y los que están en curso', async () => {
  await pool.query(`TRUNCATE pedido_items, pedidos RESTART IDENTITY CASCADE`);
  const a = (await pedir(cliente, [{ productoId: extensor.id, cantidad: 1 }])).cuerpo.pedido;
  await pedir(cliente2, [{ productoId: extensor.id, cantidad: 1 }]);
  await admin.patch(`/pedidos/${a.id}/estado`, { estado: 'confirmado' });
  const r = await admin.get('/resumen');
  assert.equal(r.cuerpo.indicadores.pedidosNuevos, 1);
  assert.equal(r.cuerpo.indicadores.pedidosEnCurso, 1);
});

test('BD: las transiciones inválidas, las cantidades fuera de rango y las promociones inválidas se rechazan', async () => {
  const { rows } = await pool.query(`SELECT id FROM clientes LIMIT 1`);
  const nuevo = async () =>
    (
      await pool.query(`INSERT INTO pedidos (cliente_id, direccion_entrega, total_clp) VALUES ($1, 'Calle 1', 1000) RETURNING id`, [
        rows[0].id,
      ])
    ).rows[0].id;
  const id = await nuevo();
  await assert.rejects(pool.query(`UPDATE pedidos SET estado = 'entregado' WHERE id = $1`, [id]), { code: '23514' });
  await pool.query(`UPDATE pedidos SET estado = 'cancelado' WHERE id = $1`, [id]);
  await assert.rejects(pool.query(`UPDATE pedidos SET estado = 'confirmado' WHERE id = $1`, [id]), { code: '23514' });
  await assert.rejects(pool.query(`INSERT INTO pedido_items VALUES ($1, $2, 'Router', 6, 1000)`, [await nuevo(), router.id]), {
    code: '23514',
  });
  await assert.rejects(
    pool.query(`INSERT INTO pedidos (cliente_id, direccion_entrega, total_clp) VALUES ($1, 'Calle 1', 0)`, [rows[0].id]),
    { code: '23514' },
  );
  await assert.rejects(
    pool.query(`UPDATE productos SET precio_promocion_clp = precio_clp + 1, promocion_texto = 'Promoción inválida' WHERE id = $1`, [
      extensor.id,
    ]),
    { code: '23514' },
  );
  await assert.rejects(pool.query(`UPDATE productos SET precio_promocion_clp = 1000 WHERE id = $1`, [extensor.id]), { code: '23514' });
});
