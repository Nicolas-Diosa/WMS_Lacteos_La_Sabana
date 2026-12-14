import os
from datetime import datetime, timedelta, timezone

import jwt
from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    create_engine,
    text,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://wms_user:wms_pass@db-auth:5432/db_auth",
)
JWT_SECRET = os.getenv("JWT_SECRET", "lacteos-la-sabana-wms-jwt-secret-2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRES_HOURS = int(os.getenv("JWT_EXPIRES_HOURS", "12"))

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Rol(Base):
    __tablename__ = "rol"

    id_rol = Column(Integer, primary_key=True, autoincrement=True)
    nombre = Column(String(30), nullable=False, unique=True)
    descripcion = Column(String(150), nullable=False)

    def to_dict(self):
        return {
            "id_rol": self.id_rol,
            "nombre": self.nombre,
            "descripcion": self.descripcion,
        }


class Usuario(Base):
    __tablename__ = "usuario"

    id_usuario = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), nullable=False, unique=True)
    nombre_completo = Column(String(100), nullable=False)
    email = Column(String(120), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    id_rol = Column(Integer, ForeignKey("rol.id_rol"), nullable=False)
    activo = Column(Boolean, nullable=False, default=True)
    fecha_creacion = Column(DateTime, nullable=False, default=datetime.utcnow)

    rol = relationship("Rol")

    def to_dict(self):
        return {
            "id_usuario": self.id_usuario,
            "username": self.username,
            "nombre_completo": self.nombre_completo,
            "email": self.email,
            "id_rol": self.id_rol,
            "rol": self.rol.nombre if self.rol else None,
            "activo": self.activo,
            "fecha_creacion": (
                self.fecha_creacion.isoformat() if self.fecha_creacion else None
            ),
        }


def seed_default_users():
    """Inserta los 3 usuarios semilla de Lácteos La Sabana S.A.S. de forma idempotente."""
    db = SessionLocal()
    try:
        roles = {r.nombre: r.id_rol for r in db.query(Rol).all()}
        if not roles:
            return
        defaults = [
            (
                "admin",
                "Brayan Valero — Director WMS",
                "admin@lacteoslasabana.com",
                "admin123",
                roles.get("ADMIN", 1),
            ),
            (
                "operario",
                "Carlos Méndez — Cuarto Frío A",
                "operario@lacteoslasabana.com",
                "operario123",
                roles.get("OPERARIO_ALMACEN", 2),
            ),
            (
                "asesor",
                "Laura Gómez — Local Gourmet Zona T",
                "asesor@lacteoslasabana.com",
                "asesor123",
                roles.get("ASESOR_POS", 3),
            ),
        ]
        for username, nombre, email, raw_pass, id_rol in defaults:
            existe = db.query(Usuario).filter(Usuario.username == username).first()
            if not existe:
                db.add(
                    Usuario(
                        username=username,
                        nombre_completo=nombre,
                        email=email,
                        password_hash=generate_password_hash(raw_pass),
                        id_rol=id_rol,
                        activo=True,
                    )
                )
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()


def create_access_token(user: Usuario) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id_usuario),
        "username": user.username,
        "nombre_completo": user.nombre_completo,
        "email": user.email,
        "rol": user.rol.nombre if user.rol else "OPERARIO_ALMACEN",
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXPIRES_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def extract_bearer_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return None


def decode_and_load_user(db):
    token = extract_bearer_token()
    if not token:
        return None, ("Token de autenticación requerido (Bearer)", 401)
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        return None, ("La sesión ha expirado. Inicie sesión nuevamente.", 401)
    except jwt.InvalidTokenError:
        return None, ("Token JWT inválido", 401)

    user_id = int(payload.get("sub", 0))
    user = db.get(Usuario, user_id)
    if not user or not user.activo:
        return None, ("Usuario inactivo o no encontrado", 401)
    return user, None


app = Flask(__name__)
CORS(app)

# Inicializar usuarios demo al arrancar
seed_default_users()


@app.get("/health")
def health():
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        return jsonify(
            {
                "service": "auth-service",
                "framework": "Flask",
                "database": "PostgreSQL (db_auth)",
                "status": "ok",
            }
        )
    except Exception as exc:
        return (
            jsonify(
                {
                    "service": "auth-service",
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


@app.get("/api/auth/roles")
def listar_roles():
    db = SessionLocal()
    try:
        roles = db.query(Rol).order_by(Rol.id_rol.asc()).all()
        return jsonify([r.to_dict() for r in roles])
    finally:
        db.close()


@app.post("/api/auth/login")
def login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip().lower()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"detail": "Ingrese usuario y contraseña"}), 400

    db = SessionLocal()
    try:
        user = (
            db.query(Usuario)
            .filter((Usuario.username == username) | (Usuario.email == username))
            .first()
        )
        if not user or not check_password_hash(user.password_hash, password):
            return jsonify({"detail": "Credenciales inválidas"}), 401
        if not user.activo:
            return jsonify({"detail": "La cuenta de usuario está desactivada"}), 403

        token = create_access_token(user)
        return jsonify(
            {
                "access_token": token,
                "token_type": "bearer",
                "expires_in_hours": JWT_EXPIRES_HOURS,
                "user": user.to_dict(),
            }
        )
    finally:
        db.close()


@app.post("/api/auth/register")
def register():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip().lower()
    nombre_completo = (data.get("nombre_completo") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    rol_nombre = (data.get("rol") or "OPERARIO_ALMACEN").strip().upper()

    if not username or not nombre_completo or not email or len(password) < 6:
        return (
            jsonify(
                {
                    "detail": "Complete username, nombre_completo, email y contraseña (mínimo 6 caracteres)"
                }
            ),
            400,
        )

    db = SessionLocal()
    try:
        if db.query(Usuario).filter(Usuario.username == username).first():
            return jsonify({"detail": f"El usuario '{username}' ya existe"}), 409
        if db.query(Usuario).filter(Usuario.email == email).first():
            return jsonify({"detail": f"El correo '{email}' ya está registrado"}), 409

        rol = db.query(Rol).filter(Rol.nombre == rol_nombre).first()
        if not rol:
            return (
                jsonify(
                    {
                        "detail": "Rol inválido (use ADMIN, OPERARIO_ALMACEN o ASESOR_POS)"
                    }
                ),
                400,
            )

        nuevo = Usuario(
            username=username,
            nombre_completo=nombre_completo,
            email=email,
            password_hash=generate_password_hash(password),
            id_rol=rol.id_rol,
            activo=True,
        )
        db.add(nuevo)
        db.commit()
        db.refresh(nuevo)

        token = create_access_token(nuevo)
        return (
            jsonify(
                {
                    "access_token": token,
                    "token_type": "bearer",
                    "expires_in_hours": JWT_EXPIRES_HOURS,
                    "user": nuevo.to_dict(),
                }
            ),
            201,
        )
    except Exception as exc:
        db.rollback()
        return jsonify({"detail": str(exc)}), 500
    finally:
        db.close()


@app.get("/api/auth/verify")
def verify_token():
    """Endpoint invocado por api-gateway para validar JWT en cada solicitud protegida."""
    db = SessionLocal()
    try:
        user, err = decode_and_load_user(db)
        if err:
            return jsonify({"valid": False, "detail": err[0]}), err[1]
        return jsonify({"valid": True, "user": user.to_dict()})
    finally:
        db.close()


@app.get("/api/auth/me")
def me():
    db = SessionLocal()
    try:
        user, err = decode_and_load_user(db)
        if err:
            return jsonify({"detail": err[0]}), err[1]
        return jsonify(user.to_dict())
    finally:
        db.close()


@app.get("/api/auth/usuarios")
def listar_usuarios():
    db = SessionLocal()
    try:
        user, err = decode_and_load_user(db)
        if err:
            return jsonify({"detail": err[0]}), err[1]
        usuarios = db.query(Usuario).order_by(Usuario.id_usuario.asc()).all()
        return jsonify([u.to_dict() for u in usuarios])
    finally:
        db.close()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5005, debug=False)
