import os
from datetime import date
import requests
from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy import Column, Date, ForeignKey, Integer, String, create_engine, text
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://wms_user:wms_pass@db-operations:5432/db_operations",
)
INVENTORY_SERVICE_URL = os.getenv(
    "INVENTORY_SERVICE_URL",
    "http://inventory-lot-service:5002",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class TipoOperacion(Base):
    __tablename__ = "tipo_operacion"

    id_tipo_operacion = Column(Integer, primary_key=True, autoincrement=True)
    tipo = Column(String(20), nullable=False, unique=True)

    def to_dict(self):
        return {
            "id_tipo_operacion": self.id_tipo_operacion,
            "tipo": self.tipo,
        }


class Operacion(Base):
    __tablename__ = "operacion"

    id_operacion = Column(Integer, primary_key=True, autoincrement=True)
    id_tipo_operacion = Column(
        Integer, ForeignKey("tipo_operacion.id_tipo_operacion"), nullable=False
    )
    fecha = Column(Date, nullable=False)

    tipo_operacion = relationship("TipoOperacion")
    detalles = relationship(
        "DetalleOperacion",
        back_populates="operacion",
        cascade="all, delete-orphan",
    )

    def to_dict(self):
        return {
            "id_operacion": self.id_operacion,
            "id_tipo_operacion": self.id_tipo_operacion,
            "tipo": self.tipo_operacion.tipo if self.tipo_operacion else None,
            "fecha": self.fecha.isoformat(),
            "detalles": [d.to_dict() for d in self.detalles],
        }


class DetalleOperacion(Base):
    __tablename__ = "detalle_operacion"

    id_operacion = Column(
        Integer, ForeignKey("operacion.id_operacion", ondelete="CASCADE"), primary_key=True
    )
    id_detalle_lote = Column(Integer, primary_key=True)
    cantidad = Column(Integer, nullable=False)

    operacion = relationship("Operacion", back_populates="detalles")

    def to_dict(self):
        return {
            "id_operacion": self.id_operacion,
            "id_detalle_lote": self.id_detalle_lote,
            "cantidad": self.cantidad,
        }


app = Flask(__name__)
CORS(app)


@app.get("/health")
def health():
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        return jsonify(
            {
                "service": "operations-service",
                "framework": "Flask",
                "database": "PostgreSQL (db_operations)",
                "status": "ok",
            }
        )
    except Exception as exc:
        return (
            jsonify(
                {
                    "service": "operations-service",
                    "framework": "Flask",
                    "database": "error",
                    "detail": str(exc),
                    "status": "degraded",
                }
            ),
            503,
        )
    finally:
        db.close()


@app.get("/api/tipos-operacion")
def listar_tipos_operacion():
    db = SessionLocal()
    try:
        tipos = (
            db.query(TipoOperacion)
            .order_by(TipoOperacion.id_tipo_operacion.asc())
            .all()
        )
        return jsonify([t.to_dict() for t in tipos])
    finally:
        db.close()


@app.get("/api/operaciones")
def listar_operaciones():
    tipo_filter = request.args.get("tipo")
    db = SessionLocal()
    try:
        query = db.query(Operacion).join(TipoOperacion)
        if tipo_filter:
            query = query.filter(TipoOperacion.tipo == tipo_filter.upper())
        ops = query.order_by(Operacion.fecha.desc(), Operacion.id_operacion.desc()).all()
        return jsonify([o.to_dict() for o in ops])
    finally:
        db.close()


@app.get("/api/operaciones/<int:id_operacion>")
def obtener_operacion(id_operacion: int):
    db = SessionLocal()
    try:
        op = db.get(Operacion, id_operacion)
        if not op:
            return jsonify({"detail": f"Operación {id_operacion} no encontrada"}), 404
        return jsonify(op.to_dict())
    finally:
        db.close()


@app.get("/api/operaciones/por-detalle-lote/<int:id_detalle_lote>")
def operaciones_por_detalle_lote(id_detalle_lote: int):
    db = SessionLocal()
    try:
        detalles = (
            db.query(DetalleOperacion)
            .join(Operacion)
            .join(TipoOperacion)
            .filter(DetalleOperacion.id_detalle_lote == id_detalle_lote)
            .order_by(Operacion.fecha.desc(), Operacion.id_operacion.desc())
            .all()
        )
        resultado = []
        for det in detalles:
            resultado.append(
                {
                    "id_operacion": det.id_operacion,
                    "tipo": det.operacion.tipo_operacion.tipo,
                    "fecha": det.operacion.fecha.isoformat(),
                    "id_detalle_lote": det.id_detalle_lote,
                    "cantidad": det.cantidad,
                }
            )
        return jsonify(resultado)
    finally:
        db.close()


def _rollback_inventory_adjustments(applied_adjustments):
    """Compensa ajustes aplicados en inventory-lot-service si falla un paso posterior (Saga)."""
    for id_detalle_lote, delta in reversed(applied_adjustments):
        try:
            requests.post(
                f"{INVENTORY_SERVICE_URL}/api/detalles-lote/{id_detalle_lote}/ajustar-stock",
                json={"delta": -delta, "validar_fefo": False},
                timeout=8,
            )
        except Exception:
            pass


@app.post("/api/operaciones")
def crear_operacion():
    """
    Registra una operación de ENTRADA o SALIDA con sus detalles.
    Si aplicar_ajuste_inventario=True (defecto), sincroniza stock con inventory-lot-service
    aplicando reglas FEFO Strict en operaciones de SALIDA.
    """
    data = request.get_json(silent=True) or {}
    detalles_in = data.get("detalles") or []
    if not detalles_in:
        return jsonify({"detail": "Debe incluir al menos un elemento en 'detalles'"}), 400

    aplicar_ajuste = bool(data.get("aplicar_ajuste_inventario", True))
    validar_fefo = bool(data.get("validar_fefo", True))

    fecha_str = data.get("fecha")
    try:
        fecha_op = date.fromisoformat(fecha_str) if fecha_str else date.today()
    except ValueError:
        return jsonify({"detail": "Formato de fecha inválido (use YYYY-MM-DD)"}), 400

    db = SessionLocal()
    applied_adjustments = []
    try:
        tipo_obj = None
        if data.get("id_tipo_operacion"):
            tipo_obj = db.get(TipoOperacion, int(data["id_tipo_operacion"]))
        elif data.get("tipo"):
            tipo_obj = (
                db.query(TipoOperacion)
                .filter(TipoOperacion.tipo == str(data["tipo"]).upper())
                .first()
            )
        if not tipo_obj:
            return (
                jsonify({"detail": "Tipo de operación inválido (use ENTRADA o SALIDA)"}),
                400,
            )

        # Agrupar cantidades si se repite id_detalle_lote en la misma operación
        agrupados = {}
        for item in detalles_in:
            id_det = int(item["id_detalle_lote"])
            cant = int(item["cantidad"])
            if cant <= 0:
                return jsonify({"detail": "La cantidad debe ser mayor a cero"}), 400
            agrupados[id_det] = agrupados.get(id_det, 0) + cant

        if aplicar_ajuste:
            es_salida = tipo_obj.tipo.upper() == "SALIDA"
            for id_det, cant in agrupados.items():
                delta = -cant if es_salida else cant
                try:
                    resp = requests.post(
                        f"{INVENTORY_SERVICE_URL}/api/detalles-lote/{id_det}/ajustar-stock",
                        json={"delta": delta, "validar_fefo": validar_fefo},
                        timeout=10,
                    )
                except requests.RequestException as exc:
                    _rollback_inventory_adjustments(applied_adjustments)
                    return (
                        jsonify(
                            {
                                "detail": f"Error comunicando con inventory-lot-service: {exc}"
                            }
                        ),
                        502,
                    )

                if resp.status_code >= 400:
                    _rollback_inventory_adjustments(applied_adjustments)
                    err_body = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"detail": resp.text}
                    return jsonify(err_body), resp.status_code

                applied_adjustments.append((id_det, delta))

        nueva_op = Operacion(
            id_tipo_operacion=tipo_obj.id_tipo_operacion,
            fecha=fecha_op,
        )
        db.add(nueva_op)
        db.flush()

        for id_det, cant in agrupados.items():
            db.add(
                DetalleOperacion(
                    id_operacion=nueva_op.id_operacion,
                    id_detalle_lote=id_det,
                    cantidad=cant,
                )
            )

        db.commit()
        db.refresh(nueva_op)
        return jsonify(nueva_op.to_dict()), 201
    except Exception as exc:
        db.rollback()
        _rollback_inventory_adjustments(applied_adjustments)
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.post("/api/operaciones/picking-fefo")
def picking_fefo_automatico():
    """
    Ejecuta picking automático dirigido por FEFO Strict para un producto y cantidad dados:
    1. Solicita a inventory-lot-service el despacho automático FEFO (orden fecha_caducidad ASC).
    2. Registra la operación de SALIDA y cada detalle_operacion en PostgreSQL.
    """
    data = request.get_json(silent=True) or {}
    try:
        id_producto = int(data["id_producto"])
        cantidad = int(data["cantidad"])
    except (KeyError, TypeError, ValueError):
        return jsonify({"detail": "Se requieren 'id_producto' y 'cantidad' enteros"}), 400

    if cantidad <= 0:
        return jsonify({"detail": "La cantidad debe ser mayor a cero"}), 400

    fecha_str = data.get("fecha")
    try:
        fecha_op = date.fromisoformat(fecha_str) if fecha_str else date.today()
    except ValueError:
        return jsonify({"detail": "Formato de fecha inválido (use YYYY-MM-DD)"}), 400

    try:
        resp = requests.post(
            f"{INVENTORY_SERVICE_URL}/api/fefo/despachar",
            json={"id_producto": id_producto, "cantidad": cantidad},
            timeout=10,
        )
    except requests.RequestException as exc:
        return jsonify({"detail": f"Error conectando con inventory-lot-service: {exc}"}), 502

    if resp.status_code >= 400:
        err_body = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"detail": resp.text}
        return jsonify(err_body), resp.status_code

    dispatch_data = resp.json()
    asignaciones = dispatch_data.get("asignaciones", [])

    db = SessionLocal()
    try:
        tipo_salida = (
            db.query(TipoOperacion).filter(TipoOperacion.tipo == "SALIDA").first()
        )
        if not tipo_salida:
            return jsonify({"detail": "Tipo de operación SALIDA no configurado"}), 500

        nueva_op = Operacion(
            id_tipo_operacion=tipo_salida.id_tipo_operacion,
            fecha=fecha_op,
        )
        db.add(nueva_op)
        db.flush()

        for asig in asignaciones:
            db.add(
                DetalleOperacion(
                    id_operacion=nueva_op.id_operacion,
                    id_detalle_lote=int(asig["id_detalle_lote"]),
                    cantidad=int(asig["cantidad_despachada"]),
                )
            )

        db.commit()
        db.refresh(nueva_op)
        return (
            jsonify(
                {
                    "operacion": nueva_op.to_dict(),
                    "detalle_fefo": dispatch_data,
                }
            ),
            201,
        )
    except Exception as exc:
        db.rollback()
        # Compensación Saga si falla la escritura local
        _rollback_inventory_adjustments(
            [(int(a["id_detalle_lote"]), -int(a["cantidad_despachada"])) for a in asignaciones]
        )
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5003, debug=False)
