-- ============================================================================
-- Base de Datos: db_reservations (Servicio de Reservas OMS - FastAPI)
-- Tablas del modelo ER: comprador, reserva, detalle_reserva
-- ============================================================================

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
    id_detalle_lote INTEGER NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (id_reserva, id_detalle_lote)
);

CREATE INDEX IF NOT EXISTS idx_reserva_comprador ON reserva (id_comprador);
CREATE INDEX IF NOT EXISTS idx_detalle_reserva_lote ON detalle_reserva (id_detalle_lote);

-- Compradores: locales gourmet propios, canal e-commerce y supermercados aliados
INSERT INTO comprador (nombre) VALUES
    ('Local Gourmet Zona T - Bogotá'),
    ('Local Gourmet Usaquén - Bogotá'),
    ('Local Gourmet Chía - Sabana'),
    ('Canal E-Commerce Nacional'),
    ('Supermercados Éxito - Regional Centro'),
    ('Carulla FreshMarket - Bogotá');

-- Reservas iniciales (pendientes y completada)
INSERT INTO reserva (id_comprador, completada) VALUES
    (1, FALSE),
    (4, FALSE),
    (5, TRUE),
    (2, FALSE);

INSERT INTO detalle_reserva (id_reserva, id_detalle_lote, cantidad) VALUES
    (1, 1, 15),
    (1, 2, 10),
    (2, 3, 12),
    (2, 6, 20),
    (3, 1, 20),
    (4, 5, 25);
