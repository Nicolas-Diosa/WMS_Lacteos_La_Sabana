# Arquitectura de Componentes (Nomenclatura Lollipop UML 2.5) — WMS Lácteos La Sabana S.A.S.

Este documento describe la arquitectura orientada a servicios (SOA) implementada para el **Warehouse Management System (WMS)** de **Lácteos La Sabana S.A.S.**, incorporando **autenticación JWT y control de roles** junto con las **11 entidades exactas del modelo Entidad-Relación** del *Informe Consolidado*.

---

## 1. Diagrama de Componentes UML 2.5 (Nomenclatura Lollipop)

![Diagrama de Componentes Lollipop](./architecture/diagrama_componentes_lollipop.svg)

- **Archivo vectorial (SVG):** `docs/architecture/diagrama_componentes_lollipop.svg`
- **Código fuente PlantUML (UML 2.5 Lollipop):** `docs/architecture/diagrama_componentes_lollipop.puml`

---

## 2. Diagrama de Despliegue en Contenedores Docker (12 Contenedores)

![Diagrama de Despliegue Docker](./architecture/diagrama_despliegue_docker.svg)

- **Archivo vectorial (SVG):** `docs/architecture/diagrama_despliegue_docker.svg`

---

## 3. Catálogo de Componentes, Interfaces Lollipop y Conectores

| Componente | Tipo / Framework | Contenedor Docker | Interfaz Provista (`—○` Ball) | Interfaces Requeridas (`—⊂` Socket) | Tecnología de Conector |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`wms-portal`** | Cliente Web (React 18 + Vite + Nginx + Login JWT) | `wms-portal-react` (`:3000→80`) | `IWMSPortalUI` | `IWMSGatewayAPI` | `HTTP/HTTPS (HTML5/JS)` y `HTTP/REST JSON + Bearer JWT (Nginx Proxy)` |
| **`api-gateway`** | API Gateway / Orquestador BFF + Filtro JWT (**FastAPI**) | `wms-api-gateway` (`:8000`) | `IWMSGatewayAPI` | `IAuthAPI`, `ICatalogoAlmacenAPI`, `IInventarioFEFOAPI`, `IOperacionesAPI`, `IReservasOMSAPI` | `HTTP/REST JSON Async (httpx)` |
| **`auth-service`** | Microservicio de Seguridad (**Flask** + Gunicorn + PyJWT) | `wms-auth-service` (`:5005`) | `IAuthAPI` | `IAuthDB` | `HTTP/REST JSON · JWT` y `DBConnection (PostgreSQL TCP:5432, psycopg2)` |
| **`catalog-warehouse-service`** | Microservicio de Dominio (**Flask** + Gunicorn) | `wms-catalog-service` (`:5001`) | `ICatalogoAlmacenAPI` | `ICatalogoDB` | `HTTP/REST JSON` y `DBConnection (PostgreSQL TCP:5432, psycopg2)` |
| **`inventory-lot-service`** | Microservicio de Dominio (**FastAPI** + Uvicorn) | `wms-inventory-service` (`:5002`) | `IInventarioFEFOAPI` | `ICatalogoAlmacenAPI`, `IInventarioDB` | `HTTP/REST JSON (httpx)` y `DBConnection (PostgreSQL TCP:5432, psycopg2)` |
| **`operations-service`** | Microservicio de Dominio (**Flask** + Gunicorn) | `wms-operations-service` (`:5003`) | `IOperacionesAPI` | `IInventarioFEFOAPI`, `IOperacionesDB` | `HTTP/REST JSON (requests)` y `DBConnection (PostgreSQL TCP:5432, psycopg2)` |
| **`reservations-service`** | Microservicio de Dominio (**FastAPI** + Uvicorn) | `wms-reservations-service` (`:5004`) | `IReservasOMSAPI` | `IInventarioFEFOAPI`, `IOperacionesAPI`, `IReservasDB` | `HTTP/REST JSON (httpx)` y `DBConnection (PostgreSQL TCP:5432, psycopg2)` |
| **`db-auth`** | Almacenamiento Seguridad (**PostgreSQL 16**) | `wms-db-auth` (`:5437→5432`) | `IAuthDB` | — | `DBConnection (PostgreSQL Wire Protocol TCP:5432)` |
| **`db-catalog`** | Almacenamiento Relacional (**PostgreSQL 16**) | `wms-db-catalog` (`:5433→5432`) | `ICatalogoDB` | — | `DBConnection (PostgreSQL Wire Protocol TCP:5432)` |
| **`db-inventory`** | Almacenamiento Relacional (**PostgreSQL 16**) | `wms-db-inventory` (`:5434→5432`) | `IInventarioDB` | — | `DBConnection (PostgreSQL Wire Protocol TCP:5432)` |
| **`db-operations`** | Almacenamiento Relacional (**PostgreSQL 16**) | `wms-db-operations` (`:5435→5432`) | `IOperacionesDB` | — | `DBConnection (PostgreSQL Wire Protocol TCP:5432)` |
| **`db-reservations`** | Almacenamiento Relacional (**PostgreSQL 16**) | `wms-db-reservations` (`:5436→5432`) | `IReservasDB` | — | `DBConnection (PostgreSQL Wire Protocol TCP:5432)` |

---

## 4. Mapeo de Entidades a Bases de Datos (Database-per-Service)

1. **`db_auth` (`auth-service` — Flask + PyJWT):**
   - `rol` (`id_rol` PK, `nombre`, `descripcion`)
   - `usuario` (`id_usuario` PK, `username`, `nombre_completo`, `email`, `password_hash`, `id_rol` FK, `activo`, `fecha_creacion`)
2. **`db_catalog` (`catalog-warehouse-service` — Flask):**
   - `producto` (`id_producto` PK, `nombre`, `vigente`)
   - `seccion_almacen` (`id_seccion` PK, `encargado`)
3. **`db_inventory` (`inventory-lot-service` — FastAPI):**
   - `estado_lote` (`id_estado` PK, `estado`)
   - `lote` (`id_lote` PK, `id_estado` FK, `fecha_recepcion`)
   - `detalle_lote` (`id_detalle_lote` PK, `id_lote` FK, `id_producto`, `id_seccion`, `cantidad`, `fecha_produccion`, `fecha_caducidad`)
4. **`db_operations` (`operations-service` — Flask):**
   - `tipo_operacion` (`id_tipo_operacion` PK, `tipo`)
   - `operacion` (`id_operacion` PK, `id_tipo_operacion` FK, `fecha`)
   - `detalle_operacion` (`id_operacion` PK/FK, `id_detalle_lote` PK, `cantidad`)
5. **`db_reservations` (`reservations-service` — FastAPI):**
   - `comprador` (`id_comprador` PK, `nombre`)
   - `reserva` (`id_reserva` PK, `id_comprador` FK, `completada`)
   - `detalle_reserva` (`id_reserva` PK/FK, `id_detalle_lote` PK, `cantidad`)

---

## 5. Flujo de Autenticación JWT

1. El usuario inicia sesión o se registra desde **`wms-portal`** (`POST /api/auth/login` o `POST /api/auth/register`).
2. **`api-gateway`** enruta la solicitud pública hacia **`auth-service`** (`:5005`), que valida el hash de contraseña contra **`db-auth`** (`PostgreSQL`) y emite un **JWT firmado (HS256)**.
3. En cada petición posterior del portal a rutas protegidas `/api/*`, **`wms-portal`** adjunta `Authorization: Bearer <token>`.
4. El middleware de **`api-gateway`** invoca `GET http://auth-service:5005/api/auth/verify` (`IAuthAPI`); si el token falta o es inválido, responde **`HTTP 401 Unauthorized`** antes de llegar a los microservicios de dominio.
