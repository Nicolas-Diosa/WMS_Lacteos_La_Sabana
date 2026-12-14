import asyncio
import os
from datetime import date
from typing import Any, Dict, List

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

CATALOG_URL = os.getenv("CATALOG_SERVICE_URL", "http://catalog-warehouse-service:5001")
INVENTORY_URL = os.getenv("INVENTORY_SERVICE_URL", "http://inventory-lot-service:5002")
OPERATIONS_URL = os.getenv("OPERATIONS_SERVICE_URL", "http://operations-service:5003")
RESERVATIONS_URL = os.getenv("RESERVATIONS_SERVICE_URL", "http://reservations-service:5004")
AUTH_URL = os.getenv("AUTH_SERVICE_URL", "http://auth-service:5005")

PUBLIC_PATHS = {
    "/health",
    "/api/health",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/roles",
    "/docs",
    "/openapi.json",
    "/redoc",
}

app = FastAPI(
    title="WMS API Gateway & SOA Orchestrator — Lácteos La Sabana S.A.S.",
    description=(
        "Punto único de entrada y orquestación SOA del Warehouse Management System (WMS) "
        "con reglas estrictas FEFO, trazabilidad end-to-end y gestión omnicanal."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def jwt_auth_middleware(request: Request, call_next):
    """Valida el token JWT contra auth-service en todas las rutas protegidas /api/*."""
    path = request.url.path.rstrip("/") or "/"
    if (
        request.method == "OPTIONS"
        or path in PUBLIC_PATHS
        or not path.startswith("/api/")
    ):
        return await call_next(request)

    auth_header = request.headers.get("authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        return JSONResponse(
            status_code=401,
            content={"detail": "Autenticación requerida. Incluya header Authorization: Bearer <token>."},
        )

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            verify_resp = await client.get(
                f"{AUTH_URL}/api/auth/verify",
                headers={"Authorization": auth_header},
            )
    except httpx.RequestError as exc:
        return JSONResponse(
            status_code=503,
            content={"detail": f"Servicio de autenticación no disponible: {exc}"},
        )

    if verify_resp.status_code != 200:
        detail = "Token inválido o expirado"
        try:
            detail = verify_resp.json().get("detail", detail)
        except Exception:
            pass
        return JSONResponse(status_code=401, content={"detail": detail})

    request.state.user = verify_resp.json().get("user")
    return await call_next(request)


async def fetch_json(client: httpx.AsyncClient, url: str) -> Any:
    resp = await client.get(url)
    if resp.status_code >= 400:
        detail = resp.text
        try:
            detail = resp.json().get("detail", detail)
        except Exception:
            pass
        raise HTTPException(status_code=resp.status_code, detail=detail)
    return resp.json()


async def proxy_request(request: Request, target_base: str, target_path: str) -> Response:
    url = f"{target_base}{target_path}"
    body = await request.body()
    headers = {}
    if "content-type" in request.headers:
        headers["content-type"] = request.headers["content-type"]
    if "authorization" in request.headers:
        headers["authorization"] = request.headers["authorization"]
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            upstream = await client.request(
                method=request.method,
                url=url,
                params=request.query_params,
                content=body,
                headers=headers,
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Servicio aguas arriba no disponible ({target_base}): {exc}",
        )

    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        media_type=upstream.headers.get("content-type", "application/json"),
    )


# ---------------------------------------------------------------------------
# Salud del ecosistema SOA
# ---------------------------------------------------------------------------
@app.get("/health")
@app.get("/api/health")
async def ecosystem_health():
    targets = [
        ("auth-service", "Flask", "PostgreSQL (db_auth)", f"{AUTH_URL}/health"),
        ("catalog-warehouse-service", "Flask", "PostgreSQL (db_catalog)", f"{CATALOG_URL}/health"),
        ("inventory-lot-service", "FastAPI", "PostgreSQL (db_inventory)", f"{INVENTORY_URL}/health"),
        ("operations-service", "Flask", "PostgreSQL (db_operations)", f"{OPERATIONS_URL}/health"),
        ("reservations-service", "FastAPI", "PostgreSQL (db_reservations)", f"{RESERVATIONS_URL}/health"),
    ]

    async def check_one(name: str, framework: str, db_label: str, url: str):
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(url)
                if r.status_code == 200:
                    data = r.json()
                    return {
                        "service": name,
                        "framework": data.get("framework", framework),
                        "database": data.get("database", db_label),
                        "status": "ok",
                    }
                return {
                    "service": name,
                    "framework": framework,
                    "database": db_label,
                    "status": "degraded",
                }
        except Exception as exc:
            return {
                "service": name,
                "framework": framework,
                "database": db_label,
                "status": "down",
                "detail": str(exc),
            }

    results = await asyncio.gather(*(check_one(*t) for t in targets))
    all_ok = all(r["status"] == "ok" for r in results)
    return {
        "gateway": {
            "service": "api-gateway",
            "framework": "FastAPI",
            "status": "ok",
        },
        "overall_status": "ok" if all_ok else "degraded",
        "services": results,
    }


# ---------------------------------------------------------------------------
# Endpoints Orquestados (Composición SOA / BFF)
# ---------------------------------------------------------------------------
@app.get("/api/dashboard")
async def dashboard_consolidado():
    """Consolida KPIs en tiempo real desde los 4 microservicios."""
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            productos, secciones, lotes, alertas, operaciones, reservas, compradores = (
                await asyncio.gather(
                    fetch_json(client, f"{CATALOG_URL}/api/productos"),
                    fetch_json(client, f"{CATALOG_URL}/api/secciones"),
                    fetch_json(client, f"{INVENTORY_URL}/api/lotes"),
                    fetch_json(client, f"{INVENTORY_URL}/api/fefo/alertas"),
                    fetch_json(client, f"{OPERATIONS_URL}/api/operaciones"),
                    fetch_json(client, f"{RESERVATIONS_URL}/api/reservas"),
                    fetch_json(client, f"{RESERVATIONS_URL}/api/compradores"),
                )
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error consolidando dashboard: {exc}")

    prod_map = {p["id_producto"]: p for p in productos}
    sec_map = {s["id_seccion"]: s for s in secciones}

    stock_por_producto: Dict[int, Dict[str, Any]] = {}
    stock_por_seccion: Dict[int, Dict[str, Any]] = {}
    stock_total = 0

    for lote in lotes:
        for det in lote.get("detalles", []):
            qty = det["cantidad"]
            stock_total += qty
            pid = det["id_producto"]
            sid = det["id_seccion"]

            if pid not in stock_por_producto:
                stock_por_producto[pid] = {
                    "id_producto": pid,
                    "nombre": prod_map.get(pid, {}).get("nombre", f"Producto #{pid}"),
                    "vigente": prod_map.get(pid, {}).get("vigente", True),
                    "stock_total": 0,
                    "lotes_activos": 0,
                }
            stock_por_producto[pid]["stock_total"] += qty
            if qty > 0:
                stock_por_producto[pid]["lotes_activos"] += 1

            if sid not in stock_por_seccion:
                stock_por_seccion[sid] = {
                    "id_seccion": sid,
                    "encargado": sec_map.get(sid, {}).get("encargado", f"Sección #{sid}"),
                    "stock_total": 0,
                }
            stock_por_seccion[sid]["stock_total"] += qty

    # Enriquecer alertas con nombre de producto y sección
    def enrich_list(items: List[dict]) -> List[dict]:
        enriched = []
        for item in items:
            copy = dict(item)
            copy["producto_nombre"] = prod_map.get(item["id_producto"], {}).get(
                "nombre", f"Producto #{item['id_producto']}"
            )
            copy["seccion_encargado"] = sec_map.get(item["id_seccion"], {}).get(
                "encargado", f"Sección #{item['id_seccion']}"
            )
            enriched.append(copy)
        return enriched

    entradas = [o for o in operaciones if o.get("tipo") == "ENTRADA"]
    salidas = [o for o in operaciones if o.get("tipo") == "SALIDA"]
    reservas_pendientes = [r for r in reservas if not r.get("completada")]
    reservas_completadas = [r for r in reservas if r.get("completada")]

    return {
        "kpis": {
            "stock_total_unidades": stock_total,
            "productos_vigentes": sum(1 for p in productos if p.get("vigente")),
            "productos_totales": len(productos),
            "secciones_almacen": len(secciones),
            "lotes_totales": len(lotes),
            "lotes_disponibles": sum(1 for l in lotes if l.get("estado") == "disponible"),
            "lotes_agotados": sum(1 for l in lotes if l.get("estado") == "agotado"),
            "operaciones_entrada": len(entradas),
            "operaciones_salida": len(salidas),
            "reservas_pendientes": len(reservas_pendientes),
            "reservas_completadas": len(reservas_completadas),
            "compradores_activos": len(compradores),
            "alertas_fefo": alertas.get("resumen", {}),
        },
        "alertas_detalle": {
            "vencidos": enrich_list(alertas.get("vencidos", [])),
            "criticos": enrich_list(alertas.get("criticos", [])),
            "atencion": enrich_list(alertas.get("atencion", [])),
            "bloqueados": enrich_list(alertas.get("bloqueados", [])),
        },
        "stock_por_producto": sorted(
            stock_por_producto.values(), key=lambda x: x["stock_total"], reverse=True
        ),
        "stock_por_seccion": sorted(
            stock_por_seccion.values(), key=lambda x: x["id_seccion"]
        ),
    }


@app.get("/api/inventario/enriquecido")
async def inventario_enriquecido():
    """Retorna lotes y detalles enriquecidos con nombres de producto y encargados de sección."""
    async with httpx.AsyncClient(timeout=12.0) as client:
        productos, secciones, lotes = await asyncio.gather(
            fetch_json(client, f"{CATALOG_URL}/api/productos"),
            fetch_json(client, f"{CATALOG_URL}/api/secciones"),
            fetch_json(client, f"{INVENTORY_URL}/api/lotes"),
        )
    prod_map = {p["id_producto"]: p for p in productos}
    sec_map = {s["id_seccion"]: s for s in secciones}

    for lote in lotes:
        for det in lote.get("detalles", []):
            p = prod_map.get(det["id_producto"], {})
            s = sec_map.get(det["id_seccion"], {})
            det["producto_nombre"] = p.get("nombre", f"Producto #{det['id_producto']}")
            det["producto_vigente"] = p.get("vigente", True)
            det["seccion_encargado"] = s.get("encargado", f"Sección #{det['id_seccion']}")

    return lotes


@app.post("/api/recepcion-lote", status_code=201)
async def recepcion_lote_orquestada(payload: Dict[str, Any]):
    """
    Flujo End-to-End de recepción desde planta (Entrada 1 del BPMN):
    1. Crea el lote + detalles en inventory-lot-service (valida productos/secciones en catalog-warehouse-service).
    2. Registra automáticamente la operación ENTRADA en operations-service (sin duplicar stock).
    """
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp_lote = await client.post(f"{INVENTORY_URL}/api/lotes", json=payload)
        if resp_lote.status_code >= 400:
            detail = resp_lote.text
            try:
                detail = resp_lote.json().get("detail", detail)
            except Exception:
                pass
            raise HTTPException(status_code=resp_lote.status_code, detail=detail)

        lote_creado = resp_lote.json()
        detalles_op = [
            {"id_detalle_lote": d["id_detalle_lote"], "cantidad": d["cantidad"]}
            for d in lote_creado.get("detalles", [])
        ]

        resp_op = await client.post(
            f"{OPERATIONS_URL}/api/operaciones",
            json={
                "tipo": "ENTRADA",
                "fecha": lote_creado.get("fecha_recepcion", date.today().isoformat()),
                "detalles": detalles_op,
                "aplicar_ajuste_inventario": False,
                "validar_fefo": False,
            },
        )
        operacion_creada = resp_op.json() if resp_op.status_code < 400 else None

    return {
        "lote": lote_creado,
        "operacion_entrada": operacion_creada,
    }


@app.get("/api/trazabilidad/lote/{id_lote}")
async def trazabilidad_lote(id_lote: int):
    """
    Trazabilidad estandarizada End-to-End de un lote en < 2 segundos
    (Objetivo de TIC 2 del PETIC: rastreabilidad completa en < 2 minutos).
    """
    async with httpx.AsyncClient(timeout=12.0) as client:
        lote = await fetch_json(client, f"{INVENTORY_URL}/api/lotes/{id_lote}")
        productos, secciones = await asyncio.gather(
            fetch_json(client, f"{CATALOG_URL}/api/productos"),
            fetch_json(client, f"{CATALOG_URL}/api/secciones"),
        )
        prod_map = {p["id_producto"]: p for p in productos}
        sec_map = {s["id_seccion"]: s for s in secciones}

        traza_detalles = []
        for det in lote.get("detalles", []):
            det_id = det["id_detalle_lote"]
            ops, res = await asyncio.gather(
                fetch_json(client, f"{OPERATIONS_URL}/api/operaciones/por-detalle-lote/{det_id}"),
                fetch_json(client, f"{RESERVATIONS_URL}/api/reservas/por-detalle-lote/{det_id}"),
            )
            det_copy = dict(det)
            det_copy["producto_nombre"] = prod_map.get(det["id_producto"], {}).get(
                "nombre", f"Producto #{det['id_producto']}"
            )
            det_copy["seccion_encargado"] = sec_map.get(det["id_seccion"], {}).get(
                "encargado", f"Sección #{det['id_seccion']}"
            )
            det_copy["operaciones"] = ops
            det_copy["reservas"] = res
            traza_detalles.append(det_copy)

    return {
        "id_lote": lote["id_lote"],
        "estado": lote["estado"],
        "fecha_recepcion": lote["fecha_recepcion"],
        "cantidad_total_actual": lote["cantidad_total"],
        "detalles_trazabilidad": traza_detalles,
    }


# ---------------------------------------------------------------------------
# Proxy transparente hacia los 4 microservicios de dominio
# ---------------------------------------------------------------------------
@app.api_route("/api/auth{rest:path}", methods=["GET", "POST"])
async def proxy_auth(request: Request, rest: str = ""):
    return await proxy_request(request, AUTH_URL, f"/api/auth{rest}")


@app.api_route("/api/productos{rest:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy_productos(request: Request, rest: str = ""):
    return await proxy_request(request, CATALOG_URL, f"/api/productos{rest}")


@app.api_route("/api/secciones{rest:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy_secciones(request: Request, rest: str = ""):
    return await proxy_request(request, CATALOG_URL, f"/api/secciones{rest}")


@app.api_route("/api/estados{rest:path}", methods=["GET", "POST"])
async def proxy_estados(request: Request, rest: str = ""):
    return await proxy_request(request, INVENTORY_URL, f"/api/estados{rest}")


@app.api_route("/api/lotes{rest:path}", methods=["GET", "POST", "PATCH"])
async def proxy_lotes(request: Request, rest: str = ""):
    return await proxy_request(request, INVENTORY_URL, f"/api/lotes{rest}")


@app.api_route("/api/detalles-lote{rest:path}", methods=["GET", "POST"])
async def proxy_detalles_lote(request: Request, rest: str = ""):
    return await proxy_request(request, INVENTORY_URL, f"/api/detalles-lote{rest}")


@app.api_route("/api/fefo{rest:path}", methods=["GET", "POST"])
async def proxy_fefo(request: Request, rest: str = ""):
    return await proxy_request(request, INVENTORY_URL, f"/api/fefo{rest}")


@app.api_route("/api/tipos-operacion{rest:path}", methods=["GET"])
async def proxy_tipos_operacion(request: Request, rest: str = ""):
    return await proxy_request(request, OPERATIONS_URL, f"/api/tipos-operacion{rest}")


@app.api_route("/api/operaciones{rest:path}", methods=["GET", "POST"])
async def proxy_operaciones(request: Request, rest: str = ""):
    return await proxy_request(request, OPERATIONS_URL, f"/api/operaciones{rest}")


@app.api_route("/api/compradores{rest:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy_compradores(request: Request, rest: str = ""):
    return await proxy_request(request, RESERVATIONS_URL, f"/api/compradores{rest}")


@app.api_route("/api/reservas{rest:path}", methods=["GET", "POST", "DELETE"])
async def proxy_reservas(request: Request, rest: str = ""):
    return await proxy_request(request, RESERVATIONS_URL, f"/api/reservas{rest}")
