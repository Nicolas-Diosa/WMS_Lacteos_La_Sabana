-- ============================================================================
-- Base de Datos: db_catalog (Servicio de Catálogo y Almacén - Flask)
-- Tablas del modelo ER: producto, seccion_almacen
-- ============================================================================

CREATE TABLE IF NOT EXISTS producto (
    id_producto INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    vigente BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS seccion_almacen (
    id_seccion INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    encargado VARCHAR(50) NOT NULL
);

-- Datos semilla representativos de Lácteos La Sabana S.A.S.
INSERT INTO producto (nombre, vigente) VALUES
    ('Queso Paipa Madurado 250g', TRUE),
    ('Queso Gouda Artesanal 500g', TRUE),
    ('Queso Campesino Fresco 500g', TRUE),
    ('Yogurt Griego Natural 1L', TRUE),
    ('Mantequilla Clarificada Ghee 250g', TRUE),
    ('Crema de Leche Premium 500ml', TRUE),
    ('Queso Azul Reserva 200g', TRUE),
    ('Leche Fermentada Ed. Especial 1L', FALSE);

INSERT INTO seccion_almacen (encargado) VALUES
    ('Carlos Méndez - Cuarto Frío A'),
    ('Laura Gómez - Cuarto Frío B'),
    ('Andrés Rojas - Cámara Maduración'),
    ('Sofía Torres - Zona Alistamiento'),
    ('Diego Vargas - Cuarentena Calidad');
