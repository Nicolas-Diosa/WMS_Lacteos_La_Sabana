# WMS Orientado a Servicios (SOA) — Lácteos La Sabana S.A.S.

Sistema de Gestión de Almacenes (**Warehouse Management System - WMS**) con arquitectura orientada a servicios (**SOA / Microservicios**), implementado en **Flask**, **FastAPI**, **PostgreSQL 16**, **React 18** y **Docker Compose**, basado en el modelo Entidad-Relación (11 entidades) y los objetivos estratégicos **PEN / PETIC** detallados en el informe consolidado para la materia.

---

## Estructura del Proyecto (`WMS/`)

```text
WMS/
├── docker-compose.yml                      # Orquestación de los 12 contenedores (7 cómputo + 5 PostgreSQL)
├── .env.example                            # Variables de entorno (PostgreSQL y JWT_SECRET)
├── README.md                               # Guía de ejecución y pruebas
├── database/
│   ├── modelo_fisico_consolidado.sql       # DDL consolidado de referencia (las 11 tablas ER)
│   ├── auth_db/                            # BD db_auth (rol, usuario) + Dockerfile
│   ├── catalog_db/                         # BD db_catalog (producto, seccion_almacen) + Dockerfile
│   ├── inventory_db/                       # BD db_inventory (estado_lote, lote, detalle_lote) + Dockerfile
│   ├── operations_db/                      # BD db_operations (tipo_operacion, operacion, detalle_operacion) + Dockerfile
│   └── reservations_db/                    # BD db_reservations (comprador, reserva, detalle_reserva) + Dockerfile
├── services/
│   ├── auth-service/                       # Microservicio Flask + PyJWT (:5005) -> db-auth
│   ├── catalog-warehouse-service/          # Microservicio Flask (:5001) -> db-catalog
│   ├── inventory-lot-service/              # Microservicio FastAPI (:5002) -> db-inventory (Motor FEFO Strict)
│   ├── operations-service/                 # Microservicio Flask (:5003) -> db-operations (Picking & Saga)
│   ├── reservations-service/               # Microservicio FastAPI (:5004) -> db-reservations (OMS Reservas)
│   └── api-gateway/                        # API Gateway / Filtro JWT / Orquestador FastAPI (:8000)
├── frontend/
│   └── wms-portal/                         # Portal Cliente React 18 + Vite + Tailwind + Nginx (:3000)
└── docs/
    ├── ARQUITECTURA_LOLLIPOP.md            # Documentación técnica de componentes, interfaces y conectores
    └── architecture/
        ├── diagrama_componentes_lollipop.svg   # Diagrama UML 2.5 con nomenclatura Lollipop (vectorial)
        ├── diagrama_componentes_lollipop.puml  # Código fuente PlantUML (UML 2.5 Lollipop)
        └── diagrama_despliegue_docker.svg      # Diagrama de despliegue de los 10 contenedores Docker
```

---

## Funcionalidades Implementadas (Alineadas al Informe Consolidado)

1. **Regla FEFO Strict (*First Expired, First Out* — PETIC TIC 3):**
   - Ordenamiento automático por `fecha_caducidad ASC`.
   - **Bloqueo automático (HTTP 409 Conflict)** si un operario intenta despachar un `detalle_lote` con vencimiento posterior existiendo otro lote disponible del mismo producto con caducidad más próxima.
   - Bloqueo automático de lotes **vencidos** o en estado **`bloqueado_calidad`** (inocuidad / INVIMA).
   - **Picking Automático FEFO** (`POST /api/operaciones/picking-fefo`) que selecciona, descuenta y registra la operación de `SALIDA` en una sola transacción con compensación Saga ante errores.
2. **Trazabilidad End-to-End en < 2 segundos (PETIC TIC 2):**
   - `GET /api/trazabilidad/lote/{id_lote}` reconstruye en tiempo real el ciclo de vida completo de cada lote: fecha de recepción, productos, cuartos fríos y encargados, todas las operaciones (`ENTRADA`/`SALIDA`) y las reservas asociadas por comprador.
3. **OMS Omnicanal de Reservas y Reabastecimiento:**
   - Creación de reservas para locales propios gourmet, canal E-Commerce y cadenas de supermercados con **auto-asignación de lotes FEFO**.
   - Despacho de reserva (`POST /api/reservas/{id}/completar`) que orquesta la operación `SALIDA` y marca `completada = true`.
4. **Recepción Orquestada desde Planta:**
   - `POST /api/recepcion-lote` valida vigencia del producto y existencia de la sección en `catalog-warehouse-service`, registra `lote` + `detalle_lote` en `inventory-lot-service` y crea automáticamente la operación `ENTRADA` en `operations-service`.

---

## Despliegue con Docker Compose

### Requisitos previos
- **Docker Desktop** (con motor WSL2 activo en Windows) y **Docker Compose v2**.

### Levantar todo el sistema (10 contenedores)
```powershell
cd "WMS"
docker compose up --build -d
```

### Verificar contenedores activos
```powershell
docker compose ps
```

### URLs de acceso
| Servicio | URL | Tecnología |
| :--- | :--- | :--- |
| **Portal Cliente WMS (con Login JWT)** | http://localhost:3000 | React 18 + Vite + Nginx |
| **API Gateway (Swagger UI)** | http://localhost:8000/docs | FastAPI + Middleware JWT |
| **Salud del Ecosistema SOA** | http://localhost:8000/api/health | FastAPI Gateway |
| **Auth Service API (JWT)** | http://localhost:5005/health | Flask + PyJWT + Gunicorn |
| **Catalog & Warehouse API** | http://localhost:5001/health | Flask + Gunicorn |
| **Inventory & FEFO API (Swagger)** | http://localhost:5002/docs | FastAPI + Uvicorn |
| **Operations API** | http://localhost:5003/health | Flask + Gunicorn |
| **Reservations OMS API (Swagger)** | http://localhost:5004/docs | FastAPI + Uvicorn |

### Credenciales de demostración (`db_auth`)
- **Administrador:** `admin` / `admin123` (`ADMIN`)
- **Operario Almacén:** `operario` / `operario123` (`OPERARIO_ALMACEN`)
- **Asesor POS:** `asesor` / `asesor123` (`ASESOR_POS`)

### Detener y limpiar volúmenes (reiniciar datos semilla)
```powershell
docker compose down -v
```
