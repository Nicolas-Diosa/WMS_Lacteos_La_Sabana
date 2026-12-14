import os
from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy import Boolean, Column, Integer, String, create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://wms_user:wms_pass@db-catalog:5432/db_catalog",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Producto(Base):
    __tablename__ = "producto"

    id_producto = Column(Integer, primary_key=True, autoincrement=True)
    nombre = Column(String(150), nullable=False)
    vigente = Column(Boolean, nullable=False, default=True)

    def to_dict(self):
        return {
            "id_producto": self.id_producto,
            "nombre": self.nombre,
            "vigente": self.vigente,
        }


class SeccionAlmacen(Base):
    __tablename__ = "seccion_almacen"

    id_seccion = Column(Integer, primary_key=True, autoincrement=True)
    encargado = Column(String(50), nullable=False)

    def to_dict(self):
        return {
            "id_seccion": self.id_seccion,
            "encargado": self.encargado,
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
                "service": "catalog-warehouse-service",
                "framework": "Flask",
                "database": "PostgreSQL (db_catalog)",
                "status": "ok",
            }
        )
    except Exception as exc:
        return (
            jsonify(
                {
                    "service": "catalog-warehouse-service",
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


# ---------------------------------------------------------------------------
# Endpoints: producto
# ---------------------------------------------------------------------------
@app.get("/api/productos")
def listar_productos():
    vigente_param = request.args.get("vigente")
    db = SessionLocal()
    try:
        query = db.query(Producto)
        if vigente_param is not None:
            vigente_bool = vigente_param.lower() in ("true", "1", "yes", "si")
            query = query.filter(Producto.vigente == vigente_bool)
        productos = query.order_by(Producto.id_producto.asc()).all()
        return jsonify([p.to_dict() for p in productos])
    finally:
        db.close()


@app.get("/api/productos/<int:id_producto>")
def obtener_producto(id_producto: int):
    db = SessionLocal()
    try:
        producto = db.get(Producto, id_producto)
        if not producto:
            return jsonify({"detail": f"Producto {id_producto} no encontrado"}), 404
        return jsonify(producto.to_dict())
    finally:
        db.close()


@app.post("/api/productos")
def crear_producto():
    data = request.get_json(silent=True) or {}
    nombre = (data.get("nombre") or "").strip()
    if not nombre:
        return jsonify({"detail": "El campo 'nombre' es obligatorio"}), 400
    if len(nombre) > 150:
        return jsonify({"detail": "El nombre no puede superar 150 caracteres"}), 400
    vigente = bool(data.get("vigente", True))

    db = SessionLocal()
    try:
        nuevo = Producto(nombre=nombre, vigente=vigente)
        db.add(nuevo)
        db.commit()
        db.refresh(nuevo)
        return jsonify(nuevo.to_dict()), 201
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.put("/api/productos/<int:id_producto>")
def actualizar_producto(id_producto: int):
    data = request.get_json(silent=True) or {}
    db = SessionLocal()
    try:
        producto = db.get(Producto, id_producto)
        if not producto:
            return jsonify({"detail": f"Producto {id_producto} no encontrado"}), 404
        if "nombre" in data:
            nombre = (data["nombre"] or "").strip()
            if not nombre or len(nombre) > 150:
                return (
                    jsonify({"detail": "Nombre inválido (1-150 caracteres)"}),
                    400,
                )
            producto.nombre = nombre
        if "vigente" in data:
            producto.vigente = bool(data["vigente"])
        db.commit()
        db.refresh(producto)
        return jsonify(producto.to_dict())
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.delete("/api/productos/<int:id_producto>")
def eliminar_o_retirar_producto(id_producto: int):
    hard = request.args.get("hard", "false").lower() == "true"
    db = SessionLocal()
    try:
        producto = db.get(Producto, id_producto)
        if not producto:
            return jsonify({"detail": f"Producto {id_producto} no encontrado"}), 404
        if hard:
            db.delete(producto)
            db.commit()
            return jsonify({"message": f"Producto {id_producto} eliminado"})
        producto.vigente = False
        db.commit()
        db.refresh(producto)
        return jsonify(producto.to_dict())
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Endpoints: seccion_almacen
# ---------------------------------------------------------------------------
@app.get("/api/secciones")
def listar_secciones():
    db = SessionLocal()
    try:
        secciones = (
            db.query(SeccionAlmacen)
            .order_by(SeccionAlmacen.id_seccion.asc())
            .all()
        )
        return jsonify([s.to_dict() for s in secciones])
    finally:
        db.close()


@app.get("/api/secciones/<int:id_seccion>")
def obtener_seccion(id_seccion: int):
    db = SessionLocal()
    try:
        seccion = db.get(SeccionAlmacen, id_seccion)
        if not seccion:
            return jsonify({"detail": f"Sección {id_seccion} no encontrada"}), 404
        return jsonify(seccion.to_dict())
    finally:
        db.close()


@app.post("/api/secciones")
def crear_seccion():
    data = request.get_json(silent=True) or {}
    encargado = (data.get("encargado") or "").strip()
    if not encargado:
        return jsonify({"detail": "El campo 'encargado' es obligatorio"}), 400
    if len(encargado) > 50:
        return jsonify({"detail": "El campo 'encargado' máximo 50 caracteres"}), 400

    db = SessionLocal()
    try:
        nueva = SeccionAlmacen(encargado=encargado)
        db.add(nueva)
        db.commit()
        db.refresh(nueva)
        return jsonify(nueva.to_dict()), 201
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.put("/api/secciones/<int:id_seccion>")
def actualizar_seccion(id_seccion: int):
    data = request.get_json(silent=True) or {}
    encargado = (data.get("encargado") or "").strip()
    if not encargado or len(encargado) > 50:
        return jsonify({"detail": "Encargado inválido (1-50 caracteres)"}), 400

    db = SessionLocal()
    try:
        seccion = db.get(SeccionAlmacen, id_seccion)
        if not seccion:
            return jsonify({"detail": f"Sección {id_seccion} no encontrada"}), 404
        seccion.encargado = encargado
        db.commit()
        db.refresh(seccion)
        return jsonify(seccion.to_dict())
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.delete("/api/secciones/<int:id_seccion>")
def eliminar_seccion(id_seccion: int):
    db = SessionLocal()
    try:
        seccion = db.get(SeccionAlmacen, id_seccion)
        if not seccion:
            return jsonify({"detail": f"Sección {id_seccion} no encontrada"}), 404
        db.delete(seccion)
        db.commit()
        return jsonify({"message": f"Sección {id_seccion} eliminada"})
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5001, debug=False)
