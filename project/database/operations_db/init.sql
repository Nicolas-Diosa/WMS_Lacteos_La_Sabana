-- ============================================================================
-- Base de Datos: db_operations (Servicio de Operaciones de Almacén - Flask)
-- Tablas del modelo ER: tipo_operacion, operacion, detalle_operacion
-- ============================================================================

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
    id_detalle_lote INTEGER NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (id_operacion, id_detalle_lote)
);

CREATE INDEX IF NOT EXISTS idx_operacion_fecha ON operacion (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_detalle_operacion_lote ON detalle_operacion (id_detalle_lote);

-- Tipos de operación del modelo de negocio
INSERT INTO tipo_operacion (tipo) VALUES
    ('ENTRADA'),
    ('SALIDA');

-- Historial inicial de entradas (desde planta) y salidas (despachos FEFO)
INSERT INTO operacion (id_tipo_operacion, fecha) VALUES
    (1, CURRENT_DATE - INTERVAL '12 days'),
    (1, CURRENT_DATE - INTERVAL '5 days'),
    (1, CURRENT_DATE - INTERVAL '1 day'),
    (2, CURRENT_DATE - INTERVAL '3 days'),
    (2, CURRENT_DATE - INTERVAL '1 day');

INSERT INTO detalle_operacion (id_operacion, id_detalle_lote, cantidad) VALUES
    (1, 1, 80),
    (1, 2, 60),
    (1, 3, 50),
    (2, 4, 120),
    (2, 5, 95),
    (2, 6, 80),
    (3, 7, 150),
    (3, 8, 110),
    (3, 9, 70),
    (3, 10, 60),
    (4, 1, 35),
    (4, 2, 30),
    (5, 3, 25),
    (5, 11, 50);
