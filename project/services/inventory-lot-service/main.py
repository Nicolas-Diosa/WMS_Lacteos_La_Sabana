import os
from datetime import date
from typing import List, Optional

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import Column, Date, ForeignKey, Integer, String, create_engine, text
from sqlalchemy.orm import Session, declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://wms_user:wms_pass@db-inventory:5432/db_inventory",
)
CATALOG_SERVICE_URL = os.getenv(
    "CATALOG_SERVICE_URL",
    "http://catalog-warehouse-service:5001",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# ---------------------------------------------------------------------------
# Modelos SQLAlchemy (fieles al ER: estado_lote, lote, detalle_lote)
# ---------------------------------------------------------------------------
class EstadoLote(Base):
    __tablename__ = "estado_lote"

    id_estado = Column(Integer, primary_key=True, autoincrement=True)
    estado = Column(String(50), nullable=False, unique=True)


class Lote(Base):
    __tablename__ = "lote"

    id_lote = Column(Integer, primary_key=True, autoincrement=True)
    id_estado = Column(Integer, ForeignKey("estado_lote.id_estado"), nullable=False)
    fecha_recepcion = Column(Date, nullable=False)

    estado_rel = relationship("EstadoLote")
    detalles = relationship(
        "DetalleLote",
        back_populates="lote",
        cascade="all, delete-orphan",
    )


class DetalleLote(Base):
    __tablename__ = "detalle_lote"

    id_detalle_lote = Column(Integer, primary_key=True, autoincrement=True)
    id_lote = Column(
        Integer, ForeignKey("lote.id_lote", ondelete="CASCADE"), nullable=False
    )
    id_producto = Column(Integer, nullable=False)
    id_seccion = Column(Integer, nullable=False)
    cantidad = Column(Integer, nullable=False)
    fecha_produccion = Column(Date, nullable=False)
    fecha_caducidad = Column(Date, nullable=False)

    lote = relationship("Lote", back_populates="detalles")


# ---------------------------------------------------------------------------
# Esquemas Pydantic
# ---------------------------------------------------------------------------
class EstadoCreate(BaseModel):
    estado: str = Field(..., min_length=1, max_length=50)


class DetalleLoteCreate(BaseModel):
    id_producto: int = Field(..., gt=0)
    id_seccion: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)
    fecha_produccion: date
    fecha_caducidad: date

    @model_validator(mode="after")
    def validar_fechas(self):
        if self.fecha_caducidad < self.fecha_produccion:
            raise ValueError(
                "fecha_caducidad no puede ser anterior a fecha_produccion"
            )
        return self


class LoteCreate(BaseModel):
    fecha_recepcion: date = Field(default_factory=date.today)
    id_estado: int = Field(default=1, gt=0)
    detalles: List[DetalleLoteCreate] = Field(..., min_length=1)


class LoteEstadoUpdate(BaseModel):
    id_estado: int = Field(..., gt=0)


class AjusteStockRequest(BaseModel):
    delta: int = Field(..., description="Positivo para entrada, negativo para salida")
    validar_fefo: bool = True


class DespachoFefoRequest(BaseModel):
    id_producto: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)


# ---------------------------------------------------------------------------
# Utilidades FEFO y serialización
# ---------------------------------------------------------------------------
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def clasificar_alerta_fefo(fecha_caducidad: date, cantidad: int, estado_lote: str) -> str:
    if cantidad == 0:
        return "AGOTADO"
    if estado_lote == "bloqueado_calidad":
        return "BLOQUEADO"
    dias = (fecha_caducidad - date.today()).days
    if dias < 0:
        return "VENCIDO"
    if dias <= 7:
        return "CRITICO"
    if dias <= 15:
        return "ATENCION"
    return "OPTIMO"


def serializar_detalle(det: DetalleLote) -> dict:
    estado_nombre = det.lote.estado_rel.estado if det.lote and det.lote.estado_rel else "disponible"
    dias = (det.fecha_caducidad - date.today()).days
    return {
        "id_detalle_lote": det.id_detalle_lote,
        "id_lote": det.id_lote,
        "id_producto": det.id_producto,
        "id_seccion": det.id_seccion,
        "cantidad": det.cantidad,
        "fecha_produccion": det.fecha_produccion.isoformat(),
        "fecha_caducidad": det.fecha_caducidad.isoformat(),
        "dias_para_vencer": dias,
        "estado_lote": estado_nombre,
        "alerta_fefo": clasificar_alerta_fefo(det.fecha_caducidad, det.cantidad, estado_nombre),
    }


def serializar_lote(lote: Lote) -> dict:
    detalles_ordenados = sorted(lote.detalles, key=lambda d: (d.fecha_caducidad, d.id_detalle_lote))
    return {
        "id_lote": lote.id_lote,
        "id_estado": lote.id_estado,
        "estado": lote.estado_rel.estado if lote.estado_rel else None,
        "fecha_recepcion": lote.fecha_recepcion.isoformat(),
        "cantidad_total": sum(d.cantidad for d in detalles_ordenados),
        "detalles": [serializar_detalle(d) for d in detalles_ordenados],
    }


def recalcular_estado_lote(db: Session, lote: Lote):
    estado_actual = lote.estado_rel.estado if lote.estado_rel else ""
    if estado_actual == "bloqueado_calidad":
        return
    total = sum(d.cantidad for d in lote.detalles)
    estado_disponible = db.query(EstadoLote).filter(EstadoLote.estado == "disponible").first()
    estado_agotado = db.query(EstadoLote).filter(EstadoLote.estado == "agotado").first()
    if total == 0 and estado_agotado:
        lote.id_estado = estado_agotado.id_estado
    elif total > 0 and estado_disponible:
        lote.id_estado = estado_disponible.id_estado


async def validar_referencias_catalogo(detalles: List[DetalleLoteCreate]):
    """Valida contra catalog-warehouse-service (Flask) que existan producto y sección."""
    product_ids = {d.id_producto for d in detalles}
    section_ids = {d.id_seccion for d in detalles}
    async with httpx.AsyncClient(timeout=8.0) as client:
        for pid in product_ids:
            try:
                r = await client.get(f"{CATALOG_SERVICE_URL}/api/productos/{pid}")
            except httpx.RequestError as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"No se pudo contactar catalog-warehouse-service: {exc}",
                )
            if r.status_code == 404:
                raise HTTPException(
                    status_code=400,
                    detail=f"El producto id_producto={pid} no existe en el catálogo",
                )
            prod = r.json()
            if not prod.get("vigente", True):
                raise HTTPException(
                    status_code=400,
                    detail=f"El producto '{prod.get('nombre')}' (ID {pid}) está retirado de producción (vigente=false)",
                )
        for sid in section_ids:
            try:
                r = await client.get(f"{CATALOG_SERVICE_URL}/api/secciones/{sid}")
            except httpx.RequestError as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"No se pudo contactar catalog-warehouse-service: {exc}",
                )
            if r.status_code == 404:
                raise HTTPException(
                    status_code=400,
                    detail=f"La sección de almacén id_seccion={sid} no existe",
                )


# ---------------------------------------------------------------------------
# Aplicación FastAPI
# ---------------------------------------------------------------------------
app = FastAPI(
    title="WMS Inventory & FEFO Lot Service",
    description="Microservicio FastAPI para gestión de lotes, detalles de lote y reglas estrictas FEFO (Lácteos La Sabana S.A.S.)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {
            "service": "inventory-lot-service",
            "framework": "FastAPI",
            "database": "PostgreSQL (db_inventory)",
            "status": "ok",
        }
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Endpoints: estado_lote
# ---------------------------------------------------------------------------
@app.get("/api/estados")
def listar_estados(db: Session = Depends(get_db)):
    estados = db.query(EstadoLote).order_by(EstadoLote.id_estado.asc()).all()
    return [{"id_estado": e.id_estado, "estado": e.estado} for e in estados]


@app.post("/api/estados", status_code=201)
def crear_estado(payload: EstadoCreate, db: Session = Depends(get_db)):
    existente = (
        db.query(EstadoLote).filter(EstadoLote.estado == payload.estado.strip()).first()
    )
    if existente:
        raise HTTPException(status_code=409, detail="El estado ya existe")
    nuevo = EstadoLote(estado=payload.estado.strip())
    db.add(nuevo)
    db.commit()
    db.refresh(nuevo)
    return {"id_estado": nuevo.id_estado, "estado": nuevo.estado}


# ---------------------------------------------------------------------------
# Endpoints: lote & detalle_lote
# ---------------------------------------------------------------------------
@app.get("/api/lotes")
def listar_lotes(db: Session = Depends(get_db)):
    lotes = (
        db.query(Lote)
        .order_by(Lote.fecha_recepcion.desc(), Lote.id_lote.desc())
        .all()
    )
    return [serializar_lote(l) for l in lotes]


@app.get("/api/lotes/{id_lote}")
def obtener_lote(id_lote: int, db: Session = Depends(get_db)):
    lote = db.get(Lote, id_lote)
    if not lote:
        raise HTTPException(status_code=404, detail=f"Lote {id_lote} no encontrado")
    return serializar_lote(lote)


@app.post("/api/lotes", status_code=201)
async def crear_lote(payload: LoteCreate, db: Session = Depends(get_db)):
    estado = db.get(EstadoLote, payload.id_estado)
    if not estado:
        raise HTTPException(
            status_code=400, detail=f"Estado de lote {payload.id_estado} no existe"
        )

    await validar_referencias_catalogo(payload.detalles)

    nuevo_lote = Lote(
        id_estado=payload.id_estado,
        fecha_recepcion=payload.fecha_recepcion,
    )
    db.add(nuevo_lote)
    db.flush()

    for det in payload.detalles:
        db.add(
            DetalleLote(
                id_lote=nuevo_lote.id_lote,
                id_producto=det.id_producto,
                id_seccion=det.id_seccion,
                cantidad=det.cantidad,
                fecha_produccion=det.fecha_produccion,
                fecha_caducidad=det.fecha_caducidad,
            )
        )

    db.commit()
    db.refresh(nuevo_lote)
    return serializar_lote(nuevo_lote)


@app.patch("/api/lotes/{id_lote}/estado")
def actualizar_estado_lote(
    id_lote: int, payload: LoteEstadoUpdate, db: Session = Depends(get_db)
):
    lote = db.get(Lote, id_lote)
    if not lote:
        raise HTTPException(status_code=404, detail=f"Lote {id_lote} no encontrado")
    estado = db.get(EstadoLote, payload.id_estado)
    if not estado:
        raise HTTPException(
            status_code=400, detail=f"Estado {payload.id_estado} no existe"
        )
    lote.id_estado = payload.id_estado
    db.commit()
    db.refresh(lote)
    return serializar_lote(lote)


@app.get("/api/detalles-lote")
def listar_detalles_lote(
    id_producto: Optional[int] = Query(default=None),
    id_seccion: Optional[int] = Query(default=None),
    solo_disponibles: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    query = db.query(DetalleLote).join(Lote).join(EstadoLote)
    if id_producto is not None:
        query = query.filter(DetalleLote.id_producto == id_producto)
    if id_seccion is not None:
        query = query.filter(DetalleLote.id_seccion == id_seccion)
    if solo_disponibles:
        query = query.filter(
            DetalleLote.cantidad > 0,
            EstadoLote.estado == "disponible",
            DetalleLote.fecha_caducidad >= date.today(),
        )
    detalles = query.order_by(
        DetalleLote.fecha_caducidad.asc(), DetalleLote.id_detalle_lote.asc()
    ).all()
    return [serializar_detalle(d) for d in detalles]


@app.get("/api/detalles-lote/{id_detalle_lote}")
def obtener_detalle_lote(id_detalle_lote: int, db: Session = Depends(get_db)):
    det = db.get(DetalleLote, id_detalle_lote)
    if not det:
        raise HTTPException(
            status_code=404, detail=f"Detalle de lote {id_detalle_lote} no encontrado"
        )
    return serializar_detalle(det)


# ---------------------------------------------------------------------------
# Motor de Reglas FEFO Strict (First Expired, First Out)
# ---------------------------------------------------------------------------
@app.get("/api/fefo/alertas")
def obtener_alertas_fefo(db: Session = Depends(get_db)):
    detalles = (
        db.query(DetalleLote)
        .join(Lote)
        .join(EstadoLote)
        .filter(DetalleLote.cantidad > 0)
        .order_by(DetalleLote.fecha_caducidad.asc())
        .all()
    )
    vencidos, criticos, atencion, optimos, bloqueados = [], [], [], [], []
    for d in detalles:
        item = serializar_detalle(d)
        alerta = item["alerta_fefo"]
        if alerta == "VENCIDO":
            vencidos.append(item)
        elif alerta == "BLOQUEADO":
            bloqueados.append(item)
        elif alerta == "CRITICO":
            criticos.append(item)
        elif alerta == "ATENCION":
            atencion.append(item)
        else:
            optimos.append(item)
    return {
        "vencidos": vencidos,
        "bloqueados": bloqueados,
        "criticos": criticos,
        "atencion": atencion,
        "resumen": {
            "total_vencidos": len(vencidos),
            "total_bloqueados": len(bloqueados),
            "total_criticos": len(criticos),
            "total_atencion": len(atencion),
            "total_optimos": len(optimos),
            "unidades_en_riesgo": sum(x["cantidad"] for x in vencidos + criticos),
        },
    }


@app.get("/api/fefo/plan/{id_producto}")
def calcular_plan_fefo(
    id_producto: int,
    cantidad: int = Query(..., gt=0),
    db: Session = Depends(get_db),
):
    candidatos = (
        db.query(DetalleLote)
        .join(Lote)
        .join(EstadoLote)
        .filter(
            DetalleLote.id_producto == id_producto,
            DetalleLote.cantidad > 0,
            EstadoLote.estado == "disponible",
            DetalleLote.fecha_caducidad >= date.today(),
        )
        .order_by(DetalleLote.fecha_caducidad.asc(), DetalleLote.id_detalle_lote.asc())
        .all()
    )
    stock_total = sum(c.cantidad for c in candidatos)
    restante = cantidad
    asignaciones = []
    for c in candidatos:
        if restante <= 0:
            break
        tomar = min(c.cantidad, restante)
        asignaciones.append(
            {
                "id_detalle_lote": c.id_detalle_lote,
                "id_lote": c.id_lote,
                "id_seccion": c.id_seccion,
                "cantidad_asignada": tomar,
                "stock_disponible": c.cantidad,
                "fecha_caducidad": c.fecha_caducidad.isoformat(),
                "dias_para_vencer": (c.fecha_caducidad - date.today()).days,
            }
        )
        restante -= tomar

    return {
        "id_producto": id_producto,
        "cantidad_solicitada": cantidad,
        "stock_total_apto": stock_total,
        "suficiente": restante == 0,
        "faltante": restante,
        "asignaciones": asignaciones,
    }


@app.post("/api/detalles-lote/{id_detalle_lote}/ajustar-stock")
def ajustar_stock(
    id_detalle_lote: int,
    payload: AjusteStockRequest,
    db: Session = Depends(get_db),
):
    det = db.get(DetalleLote, id_detalle_lote)
    if not det:
        raise HTTPException(
            status_code=404, detail=f"Detalle de lote {id_detalle_lote} no encontrado"
        )

    estado_lote = det.lote.estado_rel.estado if det.lote and det.lote.estado_rel else "disponible"

    if payload.delta < 0:
        salida = abs(payload.delta)
        if estado_lote == "bloqueado_calidad":
            raise HTTPException(
                status_code=409,
                detail=f"BLOQUEO CALIDAD: El lote #{det.id_lote} se encuentra en estado 'bloqueado_calidad' y no puede ser despachado.",
            )
        if det.fecha_caducidad < date.today():
            raise HTTPException(
                status_code=409,
                detail=f"BLOQUEO FEFO / INOCUIDAD: El detalle de lote #{det.id_detalle_lote} venció el {det.fecha_caducidad.isoformat()} y no es apto para despacho.",
            )
        if det.cantidad < salida:
            raise HTTPException(
                status_code=409,
                detail=f"Stock insuficiente en detalle_lote #{det.id_detalle_lote}: disponible={det.cantidad}, solicitado={salida}.",
            )
        if payload.validar_fefo:
            mas_proximo = (
                db.query(DetalleLote)
                .join(Lote)
                .join(EstadoLote)
                .filter(
                    DetalleLote.id_producto == det.id_producto,
                    DetalleLote.id_detalle_lote != det.id_detalle_lote,
                    DetalleLote.cantidad > 0,
                    EstadoLote.estado == "disponible",
                    DetalleLote.fecha_caducidad >= date.today(),
                    DetalleLote.fecha_caducidad < det.fecha_caducidad,
                )
                .order_by(DetalleLote.fecha_caducidad.asc())
                .first()
            )
            if mas_proximo:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"BLOQUEO FEFO STRICT: No se permite despachar el detalle #{det.id_detalle_lote} "
                        f"(vence {det.fecha_caducidad.isoformat()}) porque existe el detalle #{mas_proximo.id_detalle_lote} "
                        f"(Lote #{mas_proximo.id_lote}, stock={mas_proximo.cantidad}) con fecha de caducidad más próxima "
                        f"({mas_proximo.fecha_caducidad.isoformat()})."
                    ),
                )

    det.cantidad += payload.delta
    recalcular_estado_lote(db, det.lote)
    db.commit()
    db.refresh(det)
    return serializar_detalle(det)


@app.post("/api/fefo/despachar")
def despachar_por_fefo(
    payload: DespachoFefoRequest,
    db: Session = Depends(get_db),
):
    """Ejecuta despacho atómico en orden estricto FEFO (fecha_caducidad ASC)."""
    candidatos = (
        db.query(DetalleLote)
        .join(Lote)
        .join(EstadoLote)
        .filter(
            DetalleLote.id_producto == payload.id_producto,
            DetalleLote.cantidad > 0,
            EstadoLote.estado == "disponible",
            DetalleLote.fecha_caducidad >= date.today(),
        )
        .order_by(DetalleLote.fecha_caducidad.asc(), DetalleLote.id_detalle_lote.asc())
        .with_for_update()
        .all()
    )
    stock_total = sum(c.cantidad for c in candidatos)
    if stock_total < payload.cantidad:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Stock FEFO apto insuficiente para id_producto={payload.id_producto}: "
                f"disponible={stock_total}, solicitado={payload.cantidad}."
            ),
        )

    restante = payload.cantidad
    asignaciones = []
    lotes_afectados = set()
    for c in candidatos:
        if restante <= 0:
            break
        tomar = min(c.cantidad, restante)
        c.cantidad -= tomar
        restante -= tomar
        lotes_afectados.add(c.lote)
        asignaciones.append(
            {
                "id_detalle_lote": c.id_detalle_lote,
                "id_lote": c.id_lote,
                "id_seccion": c.id_seccion,
                "cantidad_despachada": tomar,
                "stock_restante": c.cantidad,
                "fecha_caducidad": c.fecha_caducidad.isoformat(),
            }
        )

    for lote in lotes_afectados:
        recalcular_estado_lote(db, lote)

    db.commit()
    return {
        "id_producto": payload.id_producto,
        "cantidad_total_despachada": payload.cantidad,
        "regla_aplicada": "FEFO_STRICT",
        "asignaciones": asignaciones,
    }
