import React, { useState } from 'react';
import { api, setSession } from '../api';

const DEMO_ACCOUNTS = [
  { role: 'ADMIN', user: 'admin', pass: 'admin123', area: 'Dirección de Operaciones WMS' },
  { role: 'OPERARIO_ALMACEN', user: 'operario', pass: 'operario123', area: 'Auxiliar Cuarto Frío A' },
  { role: 'ASESOR_POS', user: 'asesor', pass: 'asesor123', area: 'Local Gourmet Zona T' },
];

export default function LoginView({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [email, setEmail] = useState('');
  const [rol, setRol] = useState('OPERARIO_ALMACEN');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const resp =
        mode === 'login'
          ? await api.login({ username, password })
          : await api.register({
              username,
              nombre_completo: nombreCompleto,
              email,
              password,
              rol,
            });
      setSession(resp.access_token, resp.user);
      onAuthenticated(resp.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const selectDemo = (acc) => {
    setMode('login');
    setUsername(acc.user);
    setPassword(acc.pass);
    setError('');
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-white lg:grid-cols-12">
      {/* Panel izquierdo: especificación institucional sobria */}
      <div className="flex flex-col justify-between border-b border-zinc-800 bg-[#111315] p-8 text-zinc-200 lg:col-span-7 lg:border-b-0 lg:border-r lg:p-14">
        <div>
          <div className="flex items-center justify-between border-b border-zinc-800 pb-4 text-xs uppercase tracking-widest text-zinc-400">
            <span>Lácteos La Sabana S.A.S.</span>
            <span className="font-mono">WMS-SOA / v1.0</span>
          </div>

          <div className="mt-12 max-w-xl">
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
              Sistema de Gestión de Almacenes y Trazabilidad
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
              Control de inventario en cadena de frío bajo rotación FEFO estricta.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-zinc-400">
              Plataforma distribuida orientada a servicios para la administración de lotes,
              operaciones de entrada y salida, reservas omnicanal y trazabilidad completa entre
              plantas de producción, cuartos fríos y puntos de venta.
            </p>
          </div>

          {/* Tabla técnica de cuentas de prueba */}
          <div className="mt-12">
            <div className="mb-2 text-[11px] font-medium uppercase tracking-widest text-zinc-500">
              Cuentas precargadas en db_auth (clic en una fila para autocompletar)
            </div>
            <table className="w-full border-collapse border border-zinc-800 text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900/80 text-[10px] uppercase tracking-wider text-zinc-400">
                  <th className="px-3 py-2 font-medium">Usuario</th>
                  <th className="px-3 py-2 font-medium">Clave</th>
                  <th className="px-3 py-2 font-medium">Rol</th>
                  <th className="px-3 py-2 font-medium">Dependencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {DEMO_ACCOUNTS.map((acc) => (
                  <tr
                    key={acc.user}
                    onClick={() => selectDemo(acc)}
                    className="cursor-pointer transition-colors hover:bg-zinc-800/60"
                  >
                    <td className="px-3 py-2.5 font-mono text-white">{acc.user}</td>
                    <td className="px-3 py-2.5 font-mono text-zinc-400">{acc.pass}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-300">
                      {acc.role}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-400">{acc.area}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-3 gap-4 border-t border-zinc-800 pt-5 text-[11px] text-zinc-500">
          <div>
            <div className="font-mono text-zinc-300">AUTH / JWT HS256</div>
            <div>auth-service (Flask :5005)</div>
          </div>
          <div>
            <div className="font-mono text-zinc-300">MOTOR FEFO</div>
            <div>inventory-lot-service (FastAPI :5002)</div>
          </div>
          <div>
            <div className="font-mono text-zinc-300">ALMACENAMIENTO</div>
            <div>5 instancias PostgreSQL 16</div>
          </div>
        </div>
      </div>

      {/* Panel derecho: formulario de acceso plano y directo */}
      <div className="flex flex-col justify-center bg-white p-8 lg:col-span-5 lg:px-14">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 flex border-b border-zinc-200 text-xs font-semibold uppercase tracking-wider">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`border-b-2 pb-3 pr-6 transition-colors ${
                mode === 'login'
                  ? 'border-zinc-900 text-zinc-900'
                  : 'border-transparent text-zinc-400 hover:text-zinc-700'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setUsername('');
                setPassword('');
                setError('');
              }}
              className={`border-b-2 pb-3 px-6 transition-colors ${
                mode === 'register'
                  ? 'border-zinc-900 text-zinc-900'
                  : 'border-transparent text-zinc-400 hover:text-zinc-700'
              }`}
            >
              Registrar usuario
            </button>
          </div>

          {error && (
            <div className="mb-5 border-l-2 border-red-800 bg-red-50 px-3 py-2.5 text-xs text-red-900">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                Usuario {mode === 'login' ? 'o correo' : ''}
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="mt-1.5 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    required
                    value={nombreCompleto}
                    onChange={(e) => setNombreCompleto(e.target.value)}
                    placeholder="Sofía Torres"
                    className="mt-1.5 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                    Correo institucional
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@lacteoslasabana.com"
                    className="mt-1.5 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                    Rol operativo
                  </label>
                  <select
                    value={rol}
                    onChange={(e) => setRol(e.target.value)}
                    className="mt-1.5 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="OPERARIO_ALMACEN">OPERARIO_ALMACEN</option>
                    <option value="ASESOR_POS">ASESOR_POS</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                Contraseña
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="mt-1.5 w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full bg-[#111315] px-4 py-2.5 text-xs font-semibold uppercase tracking-widest text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              {loading
                ? 'Validando credenciales...'
                : mode === 'login'
                ? 'Ingresar al sistema'
                : 'Crear cuenta e ingresar'}
            </button>
          </form>

          <p className="mt-8 border-t border-zinc-200 pt-4 text-[11px] text-zinc-500">
            Universidad Nacional de Colombia — Proyecto Sistemas de Información.
          </p>
        </div>
      </div>
    </div>
  );
}
