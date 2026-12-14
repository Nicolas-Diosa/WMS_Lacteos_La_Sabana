-- ============================================================================
-- Base de Datos: db_inventory (Servicio de Inventario y Lotes FEFO - FastAPI)
-- Tablas del modelo ER: estado_lote, lote, detalle_lote
-- ============================================================================

CREATE TABLE IF NOT EXISTS estado_lote (
    id_estado INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    estado VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS lote (
    id_lote INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_estado INTEGER NOT NULL REFERENCES estado_lote(id_estado),
    fecha_recepcion DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS detalle_lote (
    id_detalle_lote INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_lote INTEGER NOT NULL REFERENCES lote(id_lote) ON DELETE CASCADE,
    id_producto INTEGER NOT NULL,
    id_seccion INTEGER NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad >= 0),
    fecha_produccion DATE NOT NULL,
    fecha_caducidad DATE NOT NULL,
    CHECK (fecha_caducidad >= fecha_produccion)
);

CREATE INDEX IF NOT EXISTS idx_detalle_lote_fefo
    ON detalle_lote (id_producto, fecha_caducidad ASC)
    WHERE cantidad > 0;
CREATE INDEX IF NOT EXISTS idx_detalle_lote_lote ON detalle_lote (id_lote);
CREATE INDEX IF NOT EXISTS idx_detalle_lote_seccion ON detalle_lote (id_seccion);

-- Datos semilla de estados del lote
INSERT INTO estado_lote (estado) VALUES
    ('disponible'),
    ('agotado'),
    ('bloqueado_calidad');

-- Lotes con fechas relativas a CURRENT_DATE para demostración FEFO inmediata
INSERT INTO lote (id_estado, fecha_recepcion) VALUES
    (1, CURRENT_DATE - INTERVAL '12 days'),
    (1, CURRENT_DATE - INTERVAL '5 days'),
    (1, CURRENT_DATE - INTERVAL '1 day'),
    (2, CURRENT_DATE - INTERVAL '28 days'),
    (1, CURRENT_DATE - INTERVAL '18 days');

-- Detalles de lote (productos 1..7, secciones 1..5)
INSERT INTO detalle_lote (id_lote, id_producto, id_seccion, cantidad, fecha_produccion, fecha_caducidad) VALUES
    -- Lote 1: Próximo a vencer (Prioridad FEFO #1)
    (1, 1, 3, 45, CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE + INTERVAL '4 days'),
    (1, 3, 1, 30, CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE + INTERVAL '3 days'),
    (1, 4, 2, 25, CURRENT_DATE - INTERVAL '12 days', CURRENT_DATE + INTERVAL '5 days'),
    -- Lote 2: Frescura media (Prioridad FEFO #2)
    (2, 1, 3, 120, CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE + INTERVAL '22 days'),
    (2, 2, 3, 95,  CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE + INTERVAL '35 days'),
    (2, 6, 2, 80,  CURRENT_DATE - INTERVAL '5 days', CURRENT_DATE + INTERVAL '11 days'),
    -- Lote 3: Recién llegado de planta (Mayor vida útil)
    (3, 3, 1, 150, CURRENT_DATE - INTERVAL '2 days', CURRENT_DATE + INTERVAL '18 days'),
    (3, 4, 2, 110, CURRENT_DATE - INTERVAL '2 days', CURRENT_DATE + INTERVAL '20 days'),
    (3, 5, 4, 70,  CURRENT_DATE - INTERVAL '1 day',  CURRENT_DATE + INTERVAL '60 days'),
    (3, 7, 3, 60,  CURRENT_DATE - INTERVAL '1 day',  CURRENT_DATE + INTERVAL '40 days'),
    -- Lote 4: Agotado (histórico trazable)
    (4, 2, 3, 0,   CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE + INTERVAL '10 days'),
    -- Lote 5: Producto vencido en cuarentena/alerta FEFO
    (5, 6, 5, 12,  CURRENT_DATE - INTERVAL '19 days', CURRENT_DATE - INTERVAL '2 days');
