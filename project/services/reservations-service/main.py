import os
from datetime import date
from typing import List, Optional

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, create_engine, text
from sqlalchemy.orm import Session, declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://wms_user:wms_pass@db-reservations:5432/db_reservations",
)
INVENTORY_SERVICE_URL = os.getenv(
    "INVENTORY_SERVICE_URL",
    "http://inventory-lot-service:5002",
)
OPERATIONS_SERVICE_URL = os.getenv(
    "OPERATIONS_SERVICE_URL",
    "http://operations-service:5003",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# ---------------------------------------------------------------------------
# Modelos SQLAlchemy (fieles al ER: comprador, reserva, detalle_reserva)
# ---------------------------------------------------------------------------
class Comprador(Base):
    __tablename__ = "comprador"

    id_comprador = Column(Integer, primary_key=True, autoincrement=True)
    nombre = Column(String(50), nullable=False)

    reservas = relationship("Reserva", back_populates="comprador")


class Reserva(Base):
    __tablename__ = "reserva"

    id_reserva = Column(Integer, primary_key=True, autoincrement=True)
    id_comprador = Column(
        Integer, ForeignKey("comprador.id_comprador"), nullable=False
    )
    completada = Column(Boolean, nullable=False, default=False)

    comprador = relationship("Comprador", back_populates="reservas")
    detalles = relationship(
        "DetalleReserva",
        back_populates="reserva",
        cascade="all, delete-orphan",
    )


class DetalleReserva(Base):
    __tablename__ = "detalle_reserva"

    id_reserva = Column(
        Integer,
        ForeignKey("reserva.id_reserva", ondelete="CASCADE"),
        primary_key=True,
    )
    id_detalle_lote = Column(Integer, primary_key=True)
    cantidad = Column(Integer, nullable=False)

    reserva = relationship("Reserva", back_populates="detalles")


# ---------------------------------------------------------------------------
# Esquemas Pydantic
# ---------------------------------------------------------------------------
class CompradorCreate(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=50)


class DetalleReservaInput(BaseModel):
    id_detalle_lote: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)


class ItemProductoFefoInput(BaseModel):
    id_producto: int = Field(..., gt=0)
    cantidad: int = Field(..., gt=0)


class ReservaCreate(BaseModel):
    id_comprador: int = Field(..., gt=0)
    detalles: Optional[List[DetalleReservaInput]] = None
    items_producto: Optional[List[ItemProductoFefoInput]] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def serializar_reserva(r: Reserva) -> dict:
    return {
        "id_reserva": r.id_reserva,
        "id_comprador": r.id_comprador,
        "comprador_nombre": r.comprador.nombre if r.comprador else None,
        "completada": r.completada,
        "cantidad_total": sum(d.cantidad for d in r.detalles),
        "detalles": [
            {
                "id_reserva": d.id_reserva,
                "id_detalle_lote": d.id_detalle_lote,
                "cantidad": d.cantidad,
            }
            for d in r.detalles
        ],
    }


# ---------------------------------------------------------------------------
# Aplicación FastAPI
# ---------------------------------------------------------------------------
app = FastAPI(
    title="WMS Reservations & OMS Buyers Service",
    description="Microservicio FastAPI para gestión de compradores, reservas omnicanal y despacho FEFO (Lácteos La Sabana S.A.S.)",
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
            "service": "reservations-service",
            "framework": "FastAPI",
            "database": "PostgreSQL (db_reservations)",
            "status": "ok",
        }
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Endpoints: comprador
# ---------------------------------------------------------------------------
@app.get("/api/compradores")
def listar_compradores(db: Session = Depends(get_db)):
    compradores = db.query(Comprador).order_by(Comprador.id_comprador.asc()).all()
    return [
        {"id_comprador": c.id_comprador, "nombre": c.nombre} for c in compradores
    ]


@app.get("/api/compradores/{id_comprador}")
def obtener_comprador(id_comprador: int, db: Session = Depends(get_db)):
    c = db.get(Comprador, id_comprador)
    if not c:
        raise HTTPException(
            status_code=404, detail=f"Comprador {id_comprador} no encontrado"
        )
    return {"id_comprador": c.id_comprador, "nombre": c.nombre}


@app.post("/api/compradores", status_code=201)
def crear_comprador(payload: CompradorCreate, db: Session = Depends(get_db)):
    nuevo = Comprador(nombre=payload.nombre.strip())
    db.add(nuevo)
    db.commit()
    db.refresh(nuevo)
    return {"id_comprador": nuevo.id_comprador, "nombre": nuevo.nombre}


@app.put("/api/compradores/{id_comprador}")
def actualizar_comprador(
    id_comprador: int, payload: CompradorCreate, db: Session = Depends(get_db)
):
    c = db.get(Comprador, id_comprador)
    if not c:
        raise HTTPException(
            status_code=404, detail=f"Comprador {id_comprador} no encontrado"
        )
    c.nombre = payload.nombre.strip()
    db.commit()
    db.refresh(c)
    return {"id_comprador": c.id_comprador, "nombre": c.nombre}


@app.delete("/api/compradores/{id_comprador}")
def eliminar_comprador(id_comprador: int, db: Session = Depends(get_db)):
    c = db.get(Comprador, id_comprador)
    if not c:
        raise HTTPException(
            status_code=404, detail=f"Comprador {id_comprador} no encontrado"
        )
    if c.reservas:
        raise HTTPException(
            status_code=409,
            detail="No se puede eliminar un comprador con reservas asociadas",
        )
    db.delete(c)
    db.commit()
    return {"message": f"Comprador {id_comprador} eliminado"}


# ---------------------------------------------------------------------------
# Endpoints: reserva & detalle_reserva
# ---------------------------------------------------------------------------
@app.get("/api/reservas")
def listar_reservas(
    completada: Optional[bool] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Reserva)
    if completada is not None:
        query = query.filter(Reserva.completada == completada)
    reservas = query.order_by(Reserva.id_reserva.desc()).all()
    return [serializar_reserva(r) for r in reservas]


@app.get("/api/reservas/{id_reserva}")
def obtener_reserva(id_reserva: int, db: Session = Depends(get_db)):
    r = db.get(Reserva, id_reserva)
    if not r:
        raise HTTPException(
            status_code=404, detail=f"Reserva {id_reserva} no encontrada"
        )
    return serializar_reserva(r)


@app.get("/api/reservas/por-detalle-lote/{id_detalle_lote}")
def reservas_por_detalle_lote(id_detalle_lote: int, db: Session = Depends(get_db)):
    detalles = (
        db.query(DetalleReserva)
        .join(Reserva)
        .join(Comprador)
        .filter(DetalleReserva.id_detalle_lote == id_detalle_lote)
        .order_by(Reserva.id_reserva.desc())
        .all()
    )
    return [
        {
            "id_reserva": d.id_reserva,
            "id_comprador": d.reserva.id_comprador,
            "comprador_nombre": d.reserva.comprador.nombre,
            "completada": d.reserva.completada,
            "id_detalle_lote": d.id_detalle_lote,
            "cantidad": d.cantidad,
        }
        for d in detalles
    ]


@app.post("/api/reservas", status_code=201)
async def crear_reserva(payload: ReservaCreate, db: Session = Depends(get_db)):
    comprador = db.get(Comprador, payload.id_comprador)
    if not comprador:
        raise HTTPException(
            status_code=400, detail=f"Comprador {payload.id_comprador} no existe"
        )

    if not payload.detalles and not payload.items_producto:
        raise HTTPException(
            status_code=400,
            detail="Debe enviar 'detalles' (por detalle_lote) o 'items_producto' (auto-asignación FEFO)",
        )

    agrupados: dict[int, int] = {}

    async with httpx.AsyncClient(timeout=10.0) as client:
        # Modo 1: Auto-asignación FEFO por producto
        if payload.items_producto:
            for item in payload.items_producto:
                try:
                    resp = await client.get(
                        f"{INVENTORY_SERVICE_URL}/api/fefo/plan/{item.id_producto}",
                        params={"cantidad": item.cantidad},
                    )
                except httpx.RequestError as exc:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Error conectando con inventory-lot-service: {exc}",
                    )
                if resp.status_code >= 400:
                    raise HTTPException(status_code=resp.status_code, detail=resp.json().get("detail", resp.text))
                plan = resp.json()
                if not plan.get("suficiente"):
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"Stock FEFO apto insuficiente para producto #{item.id_producto}: "
                            f"disponible={plan.get('stock_total_apto')}, solicitado={item.cantidad}."
                        ),
                    )
                for asig in plan["asignaciones"]:
                    det_id = int(asig["id_detalle_lote"])
                    agrupados[det_id] = agrupados.get(det_id, 0) + int(asig["cantidad_asignada"])

        # Modo 2: Detalles explícitos por id_detalle_lote
        if payload.detalles:
            for det in payload.detalles:
                try:
                    resp = await client.get(
                        f"{INVENTORY_SERVICE_URL}/api/detalles-lote/{det.id_detalle_lote}"
                    )
                except httpx.RequestError as exc:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Error conectando con inventory-lot-service: {exc}",
                    )
                if resp.status_code == 404:
                    raise HTTPException(
                        status_code=400,
                        detail=f"detalle_lote #{det.id_detalle_lote} no existe",
                    )
                info = resp.json()
                if info.get("alerta_fefo") in ("VENCIDO", "BLOQUEADO"):
                    raise HTTPException(
                        status_code=409,
                        detail=f"No se puede reservar detalle_lote #{det.id_detalle_lote}: estado {info.get('alerta_fefo')}",
                    )
                if info.get("cantidad", 0) < det.cantidad:
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"Stock insuficiente en detalle_lote #{det.id_detalle_lote}: "
                            f"disponible={info.get('cantidad')}, solicitado={det.cantidad}"
                        ),
                    )
                agrupados[det.id_detalle_lote] = (
                    agrupados.get(det.id_detalle_lote, 0) + det.cantidad
                )

    nueva = Reserva(id_comprador=payload.id_comprador, completada=False)
    db.add(nueva)
    db.flush()

    for id_det, cant in agrupados.items():
        db.add(
            DetalleReserva(
                id_reserva=nueva.id_reserva,
                id_detalle_lote=id_det,
                cantidad=cant,
            )
        )

    db.commit()
    db.refresh(nueva)
    return serializar_reserva(nueva)


@app.post("/api/reservas/{id_reserva}/completar")
async def completar_reserva(id_reserva: int, db: Session = Depends(get_db)):
    """
    Completa y despacha una reserva:
    1. Orquesta operación SALIDA en operations-service (que valida FEFO y descuenta stock en inventory-lot-service).
    2. Marca la reserva como completada=True.
    """
    reserva = db.get(Reserva, id_reserva)
    if not reserva:
        raise HTTPException(
            status_code=404, detail=f"Reserva {id_reserva} no encontrada"
        )
    if reserva.completada:
        raise HTTPException(
            status_code=409, detail=f"La reserva #{id_reserva} ya fue completada"
        )

    detalles_payload = [
        {"id_detalle_lote": d.id_detalle_lote, "cantidad": d.cantidad}
        for d in reserva.detalles
    ]

    async with httpx.AsyncClient(timeout=12.0) as client:
        try:
            resp = await client.post(
                f"{OPERATIONS_SERVICE_URL}/api/operaciones",
                json={
                    "tipo": "SALIDA",
                    "fecha": date.today().isoformat(),
                    "detalles": detalles_payload,
                    "aplicar_ajuste_inventario": True,
                    "validar_fefo": True,
                },
            )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Error conectando con operations-service: {exc}",
            )

    if resp.status_code >= 400:
        detail = resp.json().get("detail", resp.text) if resp.headers.get("content-type", "").startswith("application/json") else resp.text
        raise HTTPException(status_code=resp.status_code, detail=detail)

    operacion_creada = resp.json()
    reserva.completada = True
    db.commit()
    db.refresh(reserva)

    return {
        "reserva": serializar_reserva(reserva),
        "operacion_salida": operacion_creada,
    }


@app.delete("/api/reservas/{id_reserva}")
def eliminar_reserva(id_reserva: int, db: Session = Depends(get_db)):
    reserva = db.get(Reserva, id_reserva)
    if not reserva:
        raise HTTPException(
            status_code=404, detail=f"Reserva {id_reserva} no encontrada"
        )
    if reserva.completada:
        raise HTTPException(
            status_code=409,
            detail="No se puede eliminar una reserva ya completada (registro histórico)",
        )
    db.delete(reserva)
    db.commit()
    return {"message": f"Reserva {id_reserva} eliminada"}
