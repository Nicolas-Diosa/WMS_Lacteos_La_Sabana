-- ============================================================================
-- Modelo Físico Consolidado de Referencia - WMS Lácteos La Sabana S.A.S.
-- Motor: PostgreSQL 16
-- Respeta las 11 entidades exactas del modelo ER del Informe Consolidado
-- ============================================================================

CREATE TABLE IF NOT EXISTS estado_lote (
    id_estado INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    estado VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS seccion_almacen (
    id_seccion INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    encargado VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS producto (
    id_producto INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    vigente BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS lote (
    id_lote INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_estado INTEGER NOT NULL REFERENCES estado_lote(id_estado),
    fecha_recepcion DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS detalle_lote (
    id_detalle_lote INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_lote INTEGER NOT NULL REFERENCES lote(id_lote) ON DELETE CASCADE,
    id_producto INTEGER NOT NULL REFERENCES producto(id_producto),
    id_seccion INTEGER NOT NULL REFERENCES seccion_almacen(id_seccion),
    cantidad INTEGER NOT NULL CHECK (cantidad >= 0),
    fecha_produccion DATE NOT NULL,
    fecha_caducidad DATE NOT NULL,
    CHECK (fecha_caducidad >= fecha_produccion)
);

CREATE TABLE IF NOT EXISTS tipo_operacion (
    id_tipo_operacion INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo VARCHAR(20) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS operacion (
    id_operacion INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_tipo_operacion INTEGER NOT NULL REFERENCES tipo_operacion(id_tipo_operacion),
    fecha DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS detalle_operacion (
    id_operacion INTEGER NOT NULL REFERENCES operacion(id_operacion) ON DELETE CASCADE,
    id_detalle_lote INTEGER NOT NULL REFERENCES detalle_lote(id_detalle_lote),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (id_operacion, id_detalle_lote)
);

CREATE TABLE IF NOT EXISTS comprador (
    id_comprador INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS reserva (
    id_reserva INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_comprador INTEGER NOT NULL REFERENCES comprador(id_comprador),
    completada BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS detalle_reserva (
    id_reserva INTEGER NOT NULL REFERENCES reserva(id_reserva) ON DELETE CASCADE,
    id_detalle_lote INTEGER NOT NULL REFERENCES detalle_lote(id_detalle_lote),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (id_reserva, id_detalle_lote)
);

-- Índices para consultas FEFO y trazabilidad en < 2 minutos
CREATE INDEX IF NOT EXISTS idx_detalle_lote_fefo
    ON detalle_lote (id_producto, fecha_caducidad ASC)
    WHERE cantidad > 0;
CREATE INDEX IF NOT EXISTS idx_detalle_lote_lote ON detalle_lote (id_lote);
CREATE INDEX IF NOT EXISTS idx_detalle_operacion_lote ON detalle_operacion (id_detalle_lote);
CREATE INDEX IF NOT EXISTS idx_detalle_reserva_lote ON detalle_reserva (id_detalle_lote);
