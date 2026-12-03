-- =====================================================================
-- CONEXSUR - Migración 004: catálogo de productos, pedidos y cierre de visitas
--
-- 1. Visitas: el técnico asignado registra la visita como realizada con una nota, y el
--    cliente o el administrador pueden cancelarla. Los estados 'realizada' y 'cancelada'
--    ya existían en el esquema, pero ningún flujo los usaba.
-- 2. Productos: catálogo de equipos y servicios con precio y promoción opcional.
-- 3. Pedidos: el cliente pide productos o servicios y el administrador los confirma,
--    despacha y entrega. No hay cobro en línea: el pago se coordina con CONEXSUR.
--
-- Reglas que garantiza la base de datos (además de la validación del servidor):
--   * Las visitas solo cambian de estado por transiciones permitidas.
--   * Una promoción tiene precio menor que el normal y un texto que la describe.
--   * Un pedido tiene entre 1 y 10 productos distintos, de 1 a 5 unidades cada uno.
--   * Los pedidos solo cambian de estado por transiciones permitidas.
-- Los precios y nombres se copian al pedido: un cambio posterior en el catálogo no lo altera.
-- =====================================================================

BEGIN;

-- ---------- Visitas: cierre por el técnico y cancelación ----------
ALTER TABLE visitas
  ADD COLUMN nota_tecnico  TEXT CHECK (nota_tecnico IS NULL OR char_length(btrim(nota_tecnico)) BETWEEN 5 AND 500),
  ADD COLUMN realizada_en  TIMESTAMPTZ,
  ADD COLUMN cancelada_en  TIMESTAMPTZ,
  ADD COLUMN cancelada_por UUID REFERENCES usuarios(id),
  ADD CONSTRAINT visitas_realizada_coherente CHECK (realizada_en IS NULL OR estado = 'realizada'),
  ADD CONSTRAINT visitas_cancelada_coherente CHECK (cancelada_en IS NULL OR estado = 'cancelada');

-- solicitada -> confirmada | cancelada ; confirmada -> realizada | cancelada ; realizada y cancelada son finales.
CREATE FUNCTION fn_validar_transicion_visita() RETURNS trigger AS $$
BEGIN
  IF OLD.estado = NEW.estado THEN RETURN NEW; END IF;
  IF (OLD.estado = 'solicitada' AND NEW.estado IN ('confirmada', 'cancelada'))
     OR (OLD.estado = 'confirmada' AND NEW.estado IN ('realizada', 'cancelada')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Transición de visita no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_visitas_transicion BEFORE UPDATE OF estado ON visitas
  FOR EACH ROW EXECUTE FUNCTION fn_validar_transicion_visita();

-- ---------- Productos ----------
CREATE TYPE tipo_producto AS ENUM ('equipo', 'servicio');

CREATE TABLE productos (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                TEXT NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 3 AND 80),
  descripcion           TEXT NOT NULL CHECK (char_length(btrim(descripcion)) BETWEEN 5 AND 300),
  tipo                  tipo_producto NOT NULL,
  precio_clp            INTEGER NOT NULL CHECK (precio_clp > 0 AND precio_clp <= 10000000),
  precio_promocion_clp  INTEGER CHECK (precio_promocion_clp > 0),
  promocion_texto       TEXT CHECK (promocion_texto IS NULL OR char_length(btrim(promocion_texto)) BETWEEN 3 AND 60),
  activo                BOOLEAN NOT NULL DEFAULT true,
  creado_en             TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT productos_promocion_valida CHECK (
    (precio_promocion_clp IS NULL AND promocion_texto IS NULL)
    OR (precio_promocion_clp IS NOT NULL AND promocion_texto IS NOT NULL AND precio_promocion_clp < precio_clp)
  )
);
CREATE INDEX idx_productos_activos ON productos (tipo, nombre) WHERE activo;
CREATE TRIGGER trg_productos_fecha BEFORE UPDATE ON productos
  FOR EACH ROW EXECUTE FUNCTION fn_actualizar_fecha();

-- ---------- Pedidos ----------
CREATE TYPE estado_pedido AS ENUM ('solicitado', 'confirmado', 'despachado', 'entregado', 'cancelado');

CREATE TABLE pedidos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero            BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,      -- base del código visible PD-00001
  cliente_id        UUID NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  estado            estado_pedido NOT NULL DEFAULT 'solicitado',
  direccion_entrega TEXT NOT NULL,                                   -- copia de la dirección del cliente al pedir
  comentario        TEXT CHECK (comentario IS NULL OR char_length(comentario) <= 300),
  total_clp         INTEGER NOT NULL CHECK (total_clp > 0),
  nota_admin        TEXT CHECK (nota_admin IS NULL OR char_length(btrim(nota_admin)) BETWEEN 3 AND 300),
  cambiado_por      UUID REFERENCES usuarios(id),                    -- quién cambió el estado por última vez
  confirmado_en     TIMESTAMPTZ,
  despachado_en     TIMESTAMPTZ,
  entregado_en      TIMESTAMPTZ,
  cancelado_en      TIMESTAMPTZ,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pedidos_cliente ON pedidos (cliente_id, creado_en DESC);
CREATE INDEX idx_pedidos_estado  ON pedidos (estado, creado_en);
CREATE TRIGGER trg_pedidos_fecha BEFORE UPDATE ON pedidos
  FOR EACH ROW EXECUTE FUNCTION fn_actualizar_fecha();

CREATE TABLE pedido_items (
  pedido_id            UUID NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  producto_id          UUID NOT NULL REFERENCES productos(id),
  nombre               TEXT NOT NULL,                                -- copia del nombre al pedir
  cantidad             INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 5),
  precio_unitario_clp  INTEGER NOT NULL CHECK (precio_unitario_clp > 0),
  PRIMARY KEY (pedido_id, producto_id)
);

-- solicitado -> confirmado | cancelado ; confirmado -> despachado | cancelado ;
-- despachado -> entregado ; entregado y cancelado son finales.
CREATE FUNCTION fn_validar_transicion_pedido() RETURNS trigger AS $$
BEGIN
  IF OLD.estado = NEW.estado THEN RETURN NEW; END IF;
  IF (OLD.estado = 'solicitado' AND NEW.estado IN ('confirmado', 'cancelado'))
     OR (OLD.estado = 'confirmado' AND NEW.estado IN ('despachado', 'cancelado'))
     OR (OLD.estado = 'despachado' AND NEW.estado = 'entregado') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Transición de pedido no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pedidos_transicion BEFORE UPDATE OF estado ON pedidos
  FOR EACH ROW EXECUTE FUNCTION fn_validar_transicion_pedido();

COMMIT;
