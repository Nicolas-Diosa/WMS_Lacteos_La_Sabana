const BASE_URL = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'wms_jwt_token';
const USER_KEY = 'wms_auth_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  if (!response.ok) {
    const err = new Error(data?.detail || `Error HTTP ${response.status}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  // Autenticación (Flask + JWT + db_auth)
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: () => request('/api/auth/me'),
  getRoles: () => request('/api/auth/roles'),
  getUsuarios: () => request('/api/auth/usuarios'),

  // Salud y Dashboard
  getHealth: () => request('/api/health'),
  getDashboard: () => request('/api/dashboard'),

  // Catálogo y Almacén (Flask)
  getProductos: () => request('/api/productos'),
  createProducto: (payload) =>
    request('/api/productos', { method: 'POST', body: JSON.stringify(payload) }),
  updateProducto: (id, payload) =>
    request(`/api/productos/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getSecciones: () => request('/api/secciones'),
  createSeccion: (payload) =>
    request('/api/secciones', { method: 'POST', body: JSON.stringify(payload) }),
  updateSeccion: (id, payload) =>
    request(`/api/secciones/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Inventario y Lotes FEFO (FastAPI)
  getEstados: () => request('/api/estados'),
  getInventarioEnriquecido: () => request('/api/inventario/enriquecido'),
  recepcionarLote: (payload) =>
    request('/api/recepcion-lote', { method: 'POST', body: JSON.stringify(payload) }),
  cambiarEstadoLote: (idLote, idEstado) =>
    request(`/api/lotes/${idLote}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ id_estado: idEstado }),
    }),
  getPlanFefo: (idProducto, cantidad) =>
    request(`/api/fefo/plan/${idProducto}?cantidad=${cantidad}`),
  getTrazabilidadLote: (idLote) => request(`/api/trazabilidad/lote/${idLote}`),

  // Operaciones (Flask)
  getTiposOperacion: () => request('/api/tipos-operacion'),
  getOperaciones: (tipo = '') =>
    request(tipo ? `/api/operaciones?tipo=${tipo}` : '/api/operaciones'),
  crearOperacion: (payload) =>
    request('/api/operaciones', { method: 'POST', body: JSON.stringify(payload) }),
  pickingFefo: (payload) =>
    request('/api/operaciones/picking-fefo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Reservas y Compradores (FastAPI)
  getCompradores: () => request('/api/compradores'),
  createComprador: (payload) =>
    request('/api/compradores', { method: 'POST', body: JSON.stringify(payload) }),
  getReservas: () => request('/api/reservas'),
  createReserva: (payload) =>
    request('/api/reservas', { method: 'POST', body: JSON.stringify(payload) }),
  completarReserva: (idReserva) =>
    request(`/api/reservas/${idReserva}/completar`, { method: 'POST' }),
  deleteReserva: (idReserva) =>
    request(`/api/reservas/${idReserva}`, { method: 'DELETE' }),
};

export function badgeFefo(alerta) {
  switch (alerta) {
    case 'VENCIDO':
      return 'border border-red-800/40 bg-red-50 text-red-900';
    case 'BLOQUEADO':
      return 'border border-zinc-600 bg-zinc-200 text-zinc-900';
    case 'CRITICO':
      return 'border border-amber-700/40 bg-amber-50 text-amber-900';
    case 'ATENCION':
      return 'border border-yellow-700/30 bg-yellow-50/80 text-yellow-900';
    case 'OPTIMO':
      return 'border border-emerald-800/30 bg-emerald-50/70 text-emerald-900';
    case 'AGOTADO':
      return 'border border-zinc-300 bg-zinc-100 text-zinc-500';
    default:
      return 'border border-zinc-300 bg-zinc-100 text-zinc-700';
  }
}
