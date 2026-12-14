import React, { useCallback, useEffect, useState } from 'react';
import { api, clearSession, getStoredUser, getToken } from './api';
import DashboardView from './components/DashboardView';
import InventoryView from './components/InventoryView';
import OperationsView from './components/OperationsView';
import ReservationsView from './components/ReservationsView';
import CatalogView from './components/CatalogView';
import ArchitectureView from './components/ArchitectureView';
import LoginView from './components/LoginView';

const NAV = [
  { id: 'dashboard', code: '01', label: 'Resumen operativo' },
  { id: 'inventory', code: '02', label: 'Lotes e inventario' },
  { id: 'operations', code: '03', label: 'Picking y movimientos' },
  { id: 'reservations', code: '04', label: 'Reservas OMS' },
  { id: 'catalog', code: '05', label: 'Catálogo y secciones' },
  { id: 'architecture', code: '06', label: 'Estado de servicios' },
];

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(getToken()));
  const [tab, setTab] = useState('dashboard');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const [health, setHealth] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [lotes, setLotes] = useState([]);
  const [productos, setProductos] = useState([]);
  const [secciones, setSecciones] = useState([]);
  const [estados, setEstados] = useState([]);
  const [operaciones, setOperaciones] = useState([]);
  const [reservas, setReservas] = useState([]);
  const [compradores, setCompradores] = useState([]);

  const notify = useCallback((type, message) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 7000);
  }, []);

  const handleLogout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const loadAll = useCallback(async () => {
    if (!getToken()) return;
    setLoading(true);
    try {
      const [h, d, inv, prod, sec, est, ops, res, comp] = await Promise.all([
        api.getHealth(),
        api.getDashboard(),
        api.getInventarioEnriquecido(),
        api.getProductos(),
        api.getSecciones(),
        api.getEstados(),
        api.getOperaciones(),
        api.getReservas(),
        api.getCompradores(),
      ]);
      setHealth(h);
      setDashboard(d);
      setLotes(inv);
      setProductos(prod);
      setSecciones(sec);
      setEstados(est);
      setOperaciones(ops);
      setReservas(res);
      setCompradores(comp);
    } catch (err) {
      if (err.status === 401) {
        handleLogout();
        return;
      }
      notify('error', `Error de comunicación con API Gateway: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [notify, handleLogout]);

  useEffect(() => {
    if (!getToken()) {
      setCheckingAuth(false);
      return;
    }
    api
      .getMe()
      .then((profile) => {
        setUser(profile);
        setCheckingAuth(false);
      })
      .catch(() => {
        clearSession();
        setUser(null);
        setCheckingAuth(false);
      });
  }, []);

  useEffect(() => {
    if (user) {
      loadAll();
    }
  }, [user, loadAll]);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#111315] font-mono text-xs uppercase tracking-widest text-zinc-400">
        Verificando sesión JWT...
      </div>
    );
  }

  if (!user) {
    return <LoginView onAuthenticated={(u) => setUser(u)} />;
  }

  const allHealthy = health?.overall_status === 'ok';
  const activeNav = NAV.find((n) => n.id === tab);

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f4f5] text-zinc-900">
      {/* Barra superior institucional (44px) */}
      <header className="flex h-11 items-center justify-between border-b border-zinc-800 bg-[#111315] px-4 text-xs text-zinc-200">
        <div className="flex items-center gap-4">
          <span className="font-semibold tracking-wide text-white">
            LÁCTEOS LA SABANA S.A.S.
          </span>
          <span className="hidden text-zinc-600 sm:inline">|</span>
          <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
            WMS / FEFO STRICT
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-2 font-mono text-[11px] md:flex">
            <span
              className={`inline-block h-2 w-2 ${
                allHealthy ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span className="text-zinc-400">
              {allHealthy ? '6/6 SERVICIOS EN LÍNEA' : 'VERIFICANDO SERVICIOS'}
            </span>
          </div>

          <span className="hidden text-zinc-700 md:inline">|</span>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-zinc-200">{user.nombre_completo}</span>
            <span className="border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              {user.rol}
            </span>
          </div>

          <button
            onClick={loadAll}
            disabled={loading}
            className="border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
          >
            {loading ? 'Sincronizando...' : 'Actualizar'}
          </button>

          <button
            onClick={handleLogout}
            className="border border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-red-800 hover:bg-red-950 hover:text-red-200"
          >
            Salir
          </button>
        </div>
      </header>

      {/* Cuerpo principal: rail lateral fijo + área de trabajo sin tarjetas flotantes */}
      <div className="flex flex-1">
        <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-zinc-300 bg-[#ededf0]">
          <nav className="py-2">
            <div className="px-4 py-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Módulos
            </div>
            {NAV.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 border-l-2 px-4 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'border-zinc-900 bg-white font-semibold text-zinc-950'
                      : 'border-transparent text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900'
                  }`}
                >
                  <span className="font-mono text-[10px] text-zinc-400">{item.code}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-zinc-300 p-4 font-mono text-[10px] leading-relaxed text-zinc-500">
            <div>ARQUITECTURA SOA</div>
            <div>FLASK · FASTAPI · REACT</div>
            <div>POSTGRESQL 16 (5 BD)</div>
          </div>
        </aside>

        {/* Área de trabajo principal */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {/* Sub-barra de contexto */}
          <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-6 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-zinc-400">{activeNav?.code}</span>
              <span className="font-semibold uppercase tracking-wider text-zinc-800">
                {activeNav?.label}
              </span>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              Usuario: {user.username}
            </span>
          </div>

          {/* Notificación plana superior */}
          {notice && (
            <div
              className={`flex items-center justify-between border-b px-6 py-2.5 text-xs font-medium ${
                notice.type === 'error'
                  ? 'border-red-300 bg-red-50 text-red-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{notice.message}</span>
              <button
                onClick={() => setNotice(null)}
                className="font-mono text-[10px] uppercase underline"
              >
                Cerrar
              </button>
            </div>
          )}

          <main className="flex-1">
            {tab === 'dashboard' && (
              <DashboardView dashboard={dashboard} onNavigate={setTab} />
            )}
            {tab === 'inventory' && (
              <InventoryView
                lotes={lotes}
                productos={productos}
                secciones={secciones}
                estados={estados}
                onRefresh={loadAll}
                notify={notify}
              />
            )}
            {tab === 'operations' && (
              <OperationsView
                operaciones={operaciones}
                lotes={lotes}
                productos={productos}
                onRefresh={loadAll}
                notify={notify}
              />
            )}
            {tab === 'reservations' && (
              <ReservationsView
                reservas={reservas}
                compradores={compradores}
                productos={productos}
                onRefresh={loadAll}
                notify={notify}
              />
            )}
            {tab === 'catalog' && (
              <CatalogView
                productos={productos}
                secciones={secciones}
                onRefresh={loadAll}
                notify={notify}
              />
            )}
            {tab === 'architecture' && <ArchitectureView health={health} />}
          </main>
        </div>
      </div>
    </div>
  );
}
