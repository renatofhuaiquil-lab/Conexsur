-- Verificación de las reglas de integridad de CONEXSUR (PostgreSQL 16).
-- Cada prueba intenta violar una regla y la base de datos debe rechazarla.
-- Todo ocurre dentro de una transacción que se revierte al final.
-- Pruebas 1 a 5: agenda, clientes y boletas. Pruebas 6 a 16: pagos por transferencia y efectivo.
-- Uso: psql -d <base con 001_schema.sql y 003_pagos_manuales.sql aplicados> -f restricciones_bd.sql
\set VERBOSITY terse
\pset pager off
BEGIN;
INSERT INTO usuarios (correo, clave_hash, rol, nombre) VALUES
  ('tec.demo@conexsur.test', 'x', 'tecnico', 'Tecnico demo'),
  ('cli.demo@conexsur.test', 'x', 'cliente', 'Cliente demo');
INSERT INTO clientes (rut, nombre, direccion, comuna, usuario_id)
  SELECT '11111111-1', 'Cliente demo', 'Calle 1 N 100', 'Puerto Montt', id
  FROM usuarios WHERE correo = 'cli.demo@conexsur.test';

\echo '--- Prueba 1: dos visitas confirmadas que se cruzan para el mismo tecnico'
INSERT INTO visitas (cliente_id, tecnico_id, tipo, motivo, inicio, fin, estado)
  SELECT c.id, u.id, 'soporte', 'Sin internet',
         '2026-10-21 10:00-03', '2026-10-21 11:00-03', 'confirmada'
  FROM clientes c, usuarios u
  WHERE c.rut = '11111111-1' AND u.correo = 'tec.demo@conexsur.test';
SAVEPOINT s1;
INSERT INTO visitas (cliente_id, tecnico_id, tipo, motivo, inicio, fin, estado)
  SELECT c.id, u.id, 'soporte', 'Cambio de router',
         '2026-10-21 10:30-03', '2026-10-21 11:30-03', 'confirmada'
  FROM clientes c, usuarios u
  WHERE c.rut = '11111111-1' AND u.correo = 'tec.demo@conexsur.test';
ROLLBACK TO s1;

\echo '--- Prueba 2: visita confirmada sin tecnico asignado'
SAVEPOINT s2;
INSERT INTO visitas (cliente_id, tipo, motivo, inicio, fin, estado)
  SELECT c.id, 'soporte', 'Sin tecnico',
         '2026-10-22 10:00-03', '2026-10-22 11:00-03', 'confirmada'
  FROM clientes c WHERE c.rut = '11111111-1';
ROLLBACK TO s2;

\echo '--- Prueba 3: RUT con formato invalido'
SAVEPOINT s3;
INSERT INTO clientes (rut, nombre, direccion, comuna)
  VALUES ('12.345.678-5', 'RUT con puntos', 'Calle 2', 'Osorno');
ROLLBACK TO s3;

\echo '--- Prueba 4: RUT duplicado'
SAVEPOINT s4;
INSERT INTO clientes (rut, nombre, direccion, comuna)
  VALUES ('11111111-1', 'Duplicado', 'Calle 3', 'Osorno');
ROLLBACK TO s4;

\echo '--- Prueba 5: monto de boleta no positivo'
SAVEPOINT s7;
INSERT INTO boletas (cliente_id, periodo, monto_clp, vencimiento)
  SELECT id, '2026-11-01', 0, '2026-11-17'
  FROM clientes WHERE rut = '11111111-1';
ROLLBACK TO s7;

-- ---------- Pagos por transferencia con comprobante y en efectivo ----------
INSERT INTO comprobantes (subido_por, tipo, tamano_bytes, hash_sha256, contenido)
  SELECT id, 'image/png', 4, repeat('a', 64), '\x89504e47'::bytea FROM usuarios WHERE correo = 'cli.demo@conexsur.test';
INSERT INTO comprobantes (subido_por, tipo, tamano_bytes, hash_sha256, contenido)
  SELECT id, 'image/png', 4, repeat('b', 64), '\x89504e47'::bytea FROM usuarios WHERE correo = 'cli.demo@conexsur.test';
INSERT INTO boletas (cliente_id, periodo, monto_clp, vencimiento)
  SELECT id, '2026-11-01', 19990, '2026-11-10' FROM clientes WHERE rut = '11111111-1';
INSERT INTO boletas (cliente_id, periodo, monto_clp, vencimiento)
  SELECT id, '2026-12-01', 19990, '2026-12-10' FROM clientes WHERE rut = '11111111-1';

-- Pago de referencia: transferencia en revision sobre la boleta de noviembre
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-05', 'OP-1001', 'Banco Demo',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('a', 64)), repeat('a', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
INSERT INTO pago_boletas (pago_id, boleta_id, monto_clp)
  SELECT p.id, b.id, 19990 FROM pagos p, boletas b WHERE p.nro_operacion = 'OP-1001' AND b.periodo = '2026-11-01';

\echo '--- Prueba 6: transferencia sin comprobante'
SAVEPOINT s6;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-05', 'OP-2001', 'Banco Demo', c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
ROLLBACK TO s6;

\echo '--- Prueba 7: pago en efectivo sin folio de recibo'
SAVEPOINT s7;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, registrado_por)
  SELECT c.id, 'efectivo', 'por_rendir', 19990, '2026-11-05', u.id
  FROM clientes c, usuarios u WHERE c.rut = '11111111-1' AND u.correo = 'tec.demo@conexsur.test';
ROLLBACK TO s7;

\echo '--- Prueba 8: transferencia en estado por rendir (solo el efectivo puede estar por rendir)'
SAVEPOINT s8;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'por_rendir', 19990, '2026-11-05', 'OP-2002', 'Banco Demo',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('b', 64)), repeat('b', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
ROLLBACK TO s8;

\echo '--- Prueba 9: rechazar un pago sin indicar el motivo'
SAVEPOINT s9;
UPDATE pagos SET estado = 'rechazado', revisado_por = registrado_por, revisado_en = now() WHERE nro_operacion = 'OP-1001';
ROLLBACK TO s9;

\echo '--- Prueba 10: comprobante de mas de 5 MB'
SAVEPOINT s10;
INSERT INTO comprobantes (subido_por, tipo, tamano_bytes, hash_sha256, contenido)
  SELECT id, 'image/png', 5242881, repeat('c', 64), '\x00'::bytea FROM usuarios WHERE correo = 'cli.demo@conexsur.test';
ROLLBACK TO s10;

\echo '--- Prueba 11: archivo que no es JPG, PNG ni PDF'
SAVEPOINT s11;
INSERT INTO comprobantes (subido_por, tipo, tamano_bytes, hash_sha256, contenido)
  SELECT id, 'application/zip', 4, repeat('d', 64), '\x504b0304'::bytea FROM usuarios WHERE correo = 'cli.demo@conexsur.test';
ROLLBACK TO s11;

\echo '--- Prueba 12: mismo numero de operacion y banco (aunque cambie el comprobante)'
SAVEPOINT s12;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-06', 'OP-1001', 'BANCO DEMO',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('b', 64)), repeat('b', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
ROLLBACK TO s12;

\echo '--- Prueba 13: mismo comprobante (hash) con otro numero de operacion'
SAVEPOINT s13;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-06', 'OP-9999', 'Banco Demo',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('a', 64)), repeat('a', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
ROLLBACK TO s13;

\echo '--- Prueba 14: segundo pago vigente para la misma boleta'
SAVEPOINT s14;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-06', 'OP-3001', 'Banco Demo',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('b', 64)), repeat('b', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
INSERT INTO pago_boletas (pago_id, boleta_id, monto_clp)
  SELECT p.id, b.id, 19990 FROM pagos p, boletas b WHERE p.nro_operacion = 'OP-3001' AND b.periodo = '2026-11-01';
ROLLBACK TO s14;

\echo '--- Prueba 15: transicion de estado no permitida (aprobado -> en revision)'
SAVEPOINT s15;
UPDATE pagos SET estado = 'aprobado', revisado_por = registrado_por, revisado_en = now() WHERE nro_operacion = 'OP-1001';
UPDATE pagos SET estado = 'en_revision' WHERE nro_operacion = 'OP-1001';
ROLLBACK TO s15;

\echo '--- Prueba 16: folio de recibo en efectivo repetido'
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, folio_recibo, registrado_por)
  SELECT c.id, 'efectivo', 'por_rendir', 19990, '2026-12-05', 'R-0001', u.id
  FROM clientes c, usuarios u WHERE c.rut = '11111111-1' AND u.correo = 'tec.demo@conexsur.test';
SAVEPOINT s16;
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, folio_recibo, registrado_por)
  SELECT c.id, 'efectivo', 'por_rendir', 19990, '2026-12-06', 'R-0001', u.id
  FROM clientes c, usuarios u WHERE c.rut = '11111111-1' AND u.correo = 'tec.demo@conexsur.test';
ROLLBACK TO s16;

\echo '--- Control positivo: tras rechazar el pago con motivo, la boleta queda libre y el numero de operacion se puede reenviar'
UPDATE pagos SET estado = 'rechazado', motivo = 'El monto no coincide con la cartola', revisado_por = registrado_por, revisado_en = now() WHERE nro_operacion = 'OP-1001';
SELECT estado, (SELECT count(*) FROM pago_boletas WHERE vigente AND pago_id = pagos.id) AS boletas_vigentes FROM pagos WHERE nro_operacion = 'OP-1001';
INSERT INTO pagos (cliente_id, metodo, estado, monto_clp, fecha_pago, nro_operacion, banco_origen, comprobante_id, comprobante_hash, registrado_por)
  SELECT c.id, 'transferencia', 'en_revision', 19990, '2026-11-07', 'OP-1001', 'Banco Demo',
         (SELECT id FROM comprobantes WHERE hash_sha256 = repeat('b', 64)), repeat('b', 64), c.usuario_id
  FROM clientes c WHERE c.rut = '11111111-1';
INSERT INTO pago_boletas (pago_id, boleta_id, monto_clp)
  SELECT p.id, b.id, 19990 FROM pagos p, boletas b WHERE p.estado = 'en_revision' AND p.nro_operacion = 'OP-1001' AND b.periodo = '2026-11-01';
\echo 'Reenvio aceptado'
ROLLBACK;
\echo '--- Transaccion revertida: no queda ningun dato de la demostracion'
SELECT (SELECT count(*) FROM usuarios WHERE correo LIKE '%@conexsur.test') AS usuarios_demo;
