-- ============================================================================
-- Base de Datos: db_auth (Servicio de Autenticación y Roles - Flask + JWT)
-- Tablas: rol, usuario
-- ============================================================================

CREATE TABLE IF NOT EXISTS rol (
    id_rol INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(30) NOT NULL UNIQUE,
    descripcion VARCHAR(150) NOT NULL
);

CREATE TABLE IF NOT EXISTS usuario (
    id_usuario INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    nombre_completo VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    id_rol INTEGER NOT NULL REFERENCES rol(id_rol),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_usuario_username ON usuario (username);
CREATE INDEX IF NOT EXISTS idx_usuario_rol ON usuario (id_rol);

-- Roles base del WMS Lácteos La Sabana S.A.S.
INSERT INTO rol (nombre, descripcion) VALUES
    ('ADMIN', 'Dirección de Operaciones y Administración General del WMS'),
    ('OPERARIO_ALMACEN', 'Auxiliar de Almacén y Cuarto Frío (Recepción, Picking FEFO y Operaciones)'),
    ('ASESOR_POS', 'Asesor de Punto de Venta / E-Commerce (Reservas OMS y Consulta de Inventario)')
ON CONFLICT (nombre) DO NOTHING;
