// Cliente de la API. La sesión viaja en una cookie httpOnly: el JS nunca ve el token.
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

// Si el servidor no responde en este tiempo se corta el pedido y se muestra un aviso,
// en lugar de dejar un botón "cargando" para siempre.
const TIMEOUT_MS = 30_000;

const MENSAJES = {
  sin_conexion: 'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.',
  no_disponible: 'El servidor no está disponible en este momento. Intentá de nuevo en unos segundos.',
  tiempo_agotado: 'El servidor tardó demasiado en responder. Intentá de nuevo en unos segundos.',
  error: 'Ocurrió un error inesperado. Intentá de nuevo.',
};

export class ApiError extends Error {
  constructor(status, code, message, campos) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.campos = campos;
  }
}

async function request(path, { method = 'GET', body, signal, timeoutMs = TIMEOUT_MS } = {}) {
  // Un controlador propio combina la cancelación de quien llama (signal) con el tiempo máximo.
  const controller = new AbortController();
  const cancelar = () => controller.abort(signal?.reason);
  if (signal?.aborted) cancelar();
  else signal?.addEventListener('abort', cancelar, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res;
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        credentials: 'include',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      if (controller.signal.aborted) throw new ApiError(0, 'tiempo_agotado', MENSAJES.tiempo_agotado);
      throw new ApiError(0, 'sin_conexion', MENSAJES.sin_conexion);
    }

    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (!res.ok) {
      const e = data?.error;
      // Sin cuerpo JSON y con 5xx: la API no está corriendo o un proxy respondió por ella.
      if (!e && res.status >= 500) throw new ApiError(res.status, 'no_disponible', MENSAJES.no_disponible);
      throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? MENSAJES.error, e?.campos);
    }
    if (controller.signal.aborted) throw new ApiError(0, 'tiempo_agotado', MENSAJES.tiempo_agotado);
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancelar);
  }
}

const get = (path, opts) => request(path, opts);
const post = (path, body, opts) => request(path, { ...opts, method: 'POST', body: body ?? {} });
const patch = (path, body) => request(path, { method: 'PATCH', body });
const put = (path, body) => request(path, { method: 'PUT', body });
const del = (path, body) => request(path, { method: 'DELETE', body });
const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return s ? `?${s}` : '';
};

export const api = {
  googleLoginUrl: `${API_URL}/auth/google`,

  me: (opts) => get('/auth/me', opts),
  register: (data) => post('/auth/register', data),
  login: (data) => post('/auth/login', data),
  logout: () => post('/auth/logout'),

  // Curso
  curso: (opts) => get('/curso', opts),
  estadoCurso: (opts) => get('/curso/estado', opts),
  modulo: (id, opts) => get(`/curso/modulos/${encodeURIComponent(id)}`, opts),
  reproduccion: (id, opts) => get(`/curso/modulos/${encodeURIComponent(id)}/reproduccion`, opts),
  progreso: (id, data) => post(`/curso/modulos/${encodeURIComponent(id)}/progreso`, data, { timeoutMs: 10_000 }),
  evaluacion: (id, respuestas) => post(`/curso/modulos/${encodeURIComponent(id)}/evaluacion`, { respuestas }),

  // Pagos
  checkout: () => post('/pagos/checkout'),
  confirmarPago: (data, opts) => post('/pagos/confirmar', data, opts),
  misPagos: (opts) => get('/pagos', opts),

  // Cuenta
  updateAccount: (data) => patch('/account', data),
  deleteAccount: () => del('/account', { confirmacion: 'ELIMINAR' }),
  exportAccount: () => get('/account/export'),

  // Panel (instructores y admins)
  panel: {
    resumen: (opts) => get('/panel/resumen', opts),
    modulos: (opts) => get('/panel/modulos', opts),
    modulo: (id, opts) => get(`/panel/modulos/${encodeURIComponent(id)}`, opts),
    crearModulo: (data) => post('/panel/modulos', data),
    guardarModulo: (id, data) => patch(`/panel/modulos/${encodeURIComponent(id)}`, data),
    eliminarModulo: (id) => del(`/panel/modulos/${encodeURIComponent(id)}`),
    ordenarModulos: (ids) => post('/panel/modulos/orden', { ids }),
    iniciarSubida: (id) => post(`/panel/modulos/${encodeURIComponent(id)}/video/subida`),
    sincronizarVideo: (id) => post(`/panel/modulos/${encodeURIComponent(id)}/video/sincronizar`),
    asignarVideo: (id, bunnyId) => put(`/panel/modulos/${encodeURIComponent(id)}/video`, { bunny_id: bunnyId }),
    quitarVideo: (id) => del(`/panel/modulos/${encodeURIComponent(id)}/video`),
    videosBunny: (params, opts) => get(`/panel/bunny/videos${qs(params)}`, opts),
    asignacionBunny: (opts) => get('/panel/bunny/asignacion', { timeoutMs: 60_000, ...opts }),
    aplicarAsignacion: (asignaciones) => request('/panel/bunny/asignacion', { method: 'POST', body: { asignaciones }, timeoutMs: 120_000 }),
    publicarListos: () => post('/panel/modulos/publicar-listos'),
    alumnos: (params, opts) => get(`/panel/alumnos${qs(params)}`, opts),
    alumno: (id, opts) => get(`/panel/alumnos/${encodeURIComponent(id)}`, opts),
    usuarios: (params, opts) => get(`/panel/usuarios${qs(params)}`, opts),
    actualizarUsuario: (id, data) => patch(`/panel/usuarios/${encodeURIComponent(id)}`, data),
    pagos: (opts) => get('/panel/pagos', opts),
    ajustes: (opts) => get('/panel/ajustes', opts),
    guardarAjustes: (data) => put('/panel/ajustes', data),
  },
};
