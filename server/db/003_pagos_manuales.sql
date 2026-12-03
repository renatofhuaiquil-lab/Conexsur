-- =====================================================================
-- CONEXSUR - Migración 003: pagos por transferencia con comprobante y en efectivo
-- Reemplaza el diseño con Mercado Pago (HU-14 y HU-15), que se descartó por las
-- condiciones que exigen los proveedores para habilitar el servicio.
--
-- Reglas que garantiza la base de datos (además de la validación del servidor):
--   * Una boleta tiene como máximo un pago vigente (en revisión, por rendir o aprobado).
--   * Un número de operación y un comprobante (hash SHA-256) no se pueden reutilizar.
--   * El folio de un recibo en efectivo no se repite.
--   * Los estados del pago solo cambian por transiciones permitidas.
--   * Un pago rechazado, anulado o por fraude exige un motivo.
-- Un pago no se borra: se anula o se marca como fraude y queda en la auditoría.
-- =====================================================================

BEGIN;

-- ---------- Se retira el esquema de Mercado Pago ----------
DROP TABLE IF EXISTS eventos_mercadopago;
DROP TABLE IF EXISTS pagos;
DROP TYPE  IF EXISTS estado_pago;

CREATE TYPE metodo_pago AS ENUM ('transferencia', 'efectivo');
CREATE TYPE estado_pago AS ENUM ('en_revision', 'por_rendir', 'aprobado', 'rechazado', 'anulado', 'fraude');

-- ---------- Código visible de la boleta (va en la glosa de la transferencia: CNX-000123) ----------
ALTER TABLE boletas ADD COLUMN numero BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE;

-- ---------- Comprobantes (imagen o PDF de la transferencia, foto del recibo en efectivo) ----------
-- Se guardan en la base de datos: no hay carpeta pública, el respaldo los incluye y solo
-- se entregan por la API a quien tiene permiso.
CREATE TABLE comprobantes (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subido_por     UUID NOT NULL REFERENCES usuarios(id),
  tipo           TEXT NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'application/pdf')),
  tamano_bytes   INTEGER NOT NULL CHECK (tamano_bytes BETWEEN 1 AND 5242880),   -- máximo 5 MB
  hash_sha256    CHAR(64) NOT NULL,
  contenido      BYTEA NOT NULL,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_comprobantes_hash ON comprobantes (hash_sha256);

-- ---------- pagos ----------
CREATE TABLE pagos (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folio            BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,            -- código visible PG-00001
  cliente_id       UUID NOT NULL REFERENCES clientes(id),
  metodo           metodo_pago NOT NULL,
  estado           estado_pago NOT NULL,
  monto_clp        INTEGER NOT NULL CHECK (monto_clp > 0),               -- siempre igual a la suma de sus boletas
  fecha_pago       DATE NOT NULL,                                         -- día de la transferencia o del cobro (no el de la validación)
  nro_operacion    TEXT,                                                  -- transferencia
  banco_origen     TEXT,                                                  -- transferencia
  folio_recibo     TEXT,                                                  -- efectivo: número del recibo en papel
  comprobante_id   UUID REFERENCES comprobantes(id),
  comprobante_hash CHAR(64),                                              -- copia del hash para impedir reutilizarlo
  registrado_por   UUID NOT NULL REFERENCES usuarios(id),                 -- el cliente, o quien recibió el efectivo
  revisado_por     UUID REFERENCES usuarios(id),
  revisado_en      TIMESTAMPTZ,
  motivo           TEXT,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pagos_datos_transferencia CHECK (
    metodo <> 'transferencia'
    OR (nro_operacion IS NOT NULL AND banco_origen IS NOT NULL AND comprobante_id IS NOT NULL AND comprobante_hash IS NOT NULL)),
  CONSTRAINT pagos_datos_efectivo CHECK (metodo <> 'efectivo' OR folio_recibo IS NOT NULL),
  CONSTRAINT pagos_por_rendir_solo_efectivo CHECK (metodo = 'efectivo' OR estado <> 'por_rendir'),
  CONSTRAINT pagos_motivo_obligatorio CHECK (estado NOT IN ('rechazado', 'anulado', 'fraude') OR COALESCE(length(btrim(motivo)), 0) > 0),
  CONSTRAINT pagos_revision_registrada CHECK (estado IN ('en_revision', 'por_rendir') OR (revisado_por IS NOT NULL AND revisado_en IS NOT NULL))
);
CREATE INDEX idx_pagos_estado  ON pagos (estado, creado_en DESC);
CREATE INDEX idx_pagos_cliente ON pagos (cliente_id, creado_en DESC);

-- Un número de operación (por banco) y un comprobante no se reutilizan mientras el pago siga vivo.
-- Si el pago se rechazó, el cliente puede volver a enviarlo corregido.
CREATE UNIQUE INDEX uq_pagos_operacion ON pagos (lower(banco_origen), nro_operacion)
  WHERE metodo = 'transferencia' AND estado IN ('en_revision', 'aprobado', 'fraude');
CREATE UNIQUE INDEX uq_pagos_comprobante ON pagos (comprobante_hash)
  WHERE comprobante_hash IS NOT NULL AND estado IN ('en_revision', 'por_rendir', 'aprobado', 'fraude');
-- El folio de un recibo en papel nunca se repite, aunque el pago se anule.
CREATE UNIQUE INDEX uq_pagos_folio_recibo ON pagos (folio_recibo) WHERE metodo = 'efectivo';

CREATE TRIGGER trg_pagos_fecha BEFORE UPDATE ON pagos
  FOR EACH ROW EXECUTE FUNCTION fn_actualizar_fecha();

-- ---------- boletas que cubre cada pago (una transferencia puede pagar varias) ----------
CREATE TABLE pago_boletas (
  pago_id    UUID NOT NULL REFERENCES pagos(id) ON DELETE CASCADE,
  boleta_id  UUID NOT NULL REFERENCES boletas(id),
  monto_clp  INTEGER NOT NULL CHECK (monto_clp > 0),
  vigente    BOOLEAN NOT NULL DEFAULT TRUE,        -- la mantiene un trigger según el estado del pago
  PRIMARY KEY (pago_id, boleta_id)
);
-- Una boleta no puede tener dos pagos vigentes a la vez.
CREATE UNIQUE INDEX uq_boleta_pago_vigente ON pago_boletas (boleta_id) WHERE vigente;

-- ---------- Transiciones de estado permitidas ----------
--   en_revision -> aprobado | rechazado | fraude
--   por_rendir  -> aprobado | rechazado
--   aprobado    -> anulado | fraude
--   rechazado, anulado y fraude son finales.
CREATE FUNCTION fn_validar_transicion_pago() RETURNS trigger AS $$
BEGIN
  IF OLD.estado = NEW.estado THEN RETURN NEW; END IF;
  IF (OLD.estado = 'en_revision' AND NEW.estado IN ('aprobado', 'rechazado', 'fraude'))
     OR (OLD.estado = 'por_rendir' AND NEW.estado IN ('aprobado', 'rechazado'))
     OR (OLD.estado = 'aprobado'   AND NEW.estado IN ('anulado', 'fraude')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Transición de pago no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pagos_transicion BEFORE UPDATE OF estado ON pagos
  FOR EACH ROW EXECUTE FUNCTION fn_validar_transicion_pago();

CREATE FUNCTION fn_sincronizar_vigencia_pago() RETURNS trigger AS $$
BEGIN
  UPDATE pago_boletas SET vigente = (NEW.estado IN ('en_revision', 'por_rendir', 'aprobado')) WHERE pago_id = NEW.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pagos_vigencia AFTER UPDATE OF estado ON pagos
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado)
  EXECUTE FUNCTION fn_sincronizar_vigencia_pago();

COMMIT;
