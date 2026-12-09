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
  /** `datos`: el resto del error de la API (por ejemplo, `curso` con la dirección del curso que hay que comprar). */
  constructor(status, code, message, campos, datos = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.campos = campos;
    this.datos = datos;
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
      throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? MENSAJES.error, e?.campos, e ?? {});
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
const enc = encodeURIComponent;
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

  // Contraseña olvidada. El token del enlace viaja siempre en el cuerpo del pedido, nunca en una URL.
  olvide: (email) => post('/auth/olvide', { email }),
  verificarEnlace: (token, opts) => post('/auth/restablecer/verificar', { token }, opts),
  restablecer: (data) => post('/auth/restablecer', data),

  // Cursos
  cursos: (opts) => get('/cursos', opts),
  cursoPublico: (slug, opts) => get(`/cursos/${enc(slug)}`, opts),
  misCursos: (opts) => get('/cursos/mios', opts),
  estadoCurso: (slug, opts) => get(`/cursos/${enc(slug)}/estado`, opts),

  // Módulos
  modulo: (id, opts) => get(`/modulos/${enc(id)}`, opts),
  reproduccion: (id, opts) => get(`/modulos/${enc(id)}/reproduccion`, opts),
  progreso: (id, data) => post(`/modulos/${enc(id)}/progreso`, data, { timeoutMs: 10_000 }),
  evaluacion: (id, respuestas) => post(`/modulos/${enc(id)}/evaluacion`, { respuestas }),

  // Pagos (cada curso se compra por separado)
  checkout: (curso) => post('/pagos/checkout', { curso }),
  confirmarPago: (data, opts) => post('/pagos/confirmar', data, opts),
  misPagos: (opts) => get('/pagos', opts),

  // Cuenta
  updateAccount: (data) => patch('/account', data),
  cambiarContrasena: (data) => post('/account/contrasena', data),
  deleteAccount: () => del('/account', { confirmacion: 'ELIMINAR' }),
  exportAccount: () => get('/account/export'),

  // Instructores (escuelas): cupos y alumnos anotados
  instructor: {
    resumen: (opts) => get('/instructor', opts),
    inscribir: (data) => request('/instructor/inscripciones', { method: 'POST', body: data, timeoutMs: 90_000 }),
    comprarCupos: (data) => post('/instructor/cupos', data),
    reintentarPago: (id) => post(`/instructor/pagos/${enc(id)}/reintentar`),
    alumno: (id, opts) => get(`/instructor/alumnos/${enc(id)}`, opts),
    invitacion: (id, data) => post(`/instructor/alumnos/${enc(id)}/invitacion`, data),
    corregirAlumno: (id, data) => patch(`/instructor/alumnos/${enc(id)}`, data),
  },

  // Panel (editores y admins)
  panel: {
    resumen: (opts) => get('/panel/resumen', opts),
    cursos: (opts) => get('/panel/cursos', opts),
    curso: (id, opts) => get(`/panel/cursos/${enc(id)}`, opts),
    crearCurso: (data) => post('/panel/cursos', data),
    guardarCurso: (id, data) => patch(`/panel/cursos/${enc(id)}`, data),
    eliminarCurso: (id) => del(`/panel/cursos/${enc(id)}`),
    ordenarCursos: (ids) => post('/panel/cursos/orden', { ids }),
    modulos: (params, opts) => get(`/panel/modulos${qs(params ?? {})}`, opts),
    modulo: (id, opts) => get(`/panel/modulos/${enc(id)}`, opts),
    crearModulo: (data) => post('/panel/modulos', data),
    guardarModulo: (id, data) => patch(`/panel/modulos/${enc(id)}`, data),
    eliminarModulo: (id) => del(`/panel/modulos/${enc(id)}`),
    ordenarModulos: (curso, ids) => post('/panel/modulos/orden', { curso, ids }),
    iniciarSubida: (id) => post(`/panel/modulos/${enc(id)}/video/subida`),
    sincronizarVideo: (id) => post(`/panel/modulos/${enc(id)}/video/sincronizar`),
    asignarVideo: (id, bunnyId) => put(`/panel/modulos/${enc(id)}/video`, { bunny_id: bunnyId }),
    quitarVideo: (id) => del(`/panel/modulos/${enc(id)}/video`),
    videosBunny: (params, opts) => get(`/panel/bunny/videos${qs(params)}`, opts),
    asignacionBunny: (params, opts) => get(`/panel/bunny/asignacion${qs(params ?? {})}`, { timeoutMs: 60_000, ...opts }),
    aplicarAsignacion: (curso, asignaciones) =>
      request('/panel/bunny/asignacion', { method: 'POST', body: { curso, asignaciones }, timeoutMs: 120_000 }),
    publicarListos: (curso) => post('/panel/modulos/publicar-listos', curso ? { curso } : {}),
    alumnos: (params, opts) => get(`/panel/alumnos${qs(params)}`, opts),
    alumno: (id, opts) => get(`/panel/alumnos/${enc(id)}`, opts),
    usuarios: (params, opts) => get(`/panel/usuarios${qs(params)}`, opts),
    actualizarUsuario: (id, data) => patch(`/panel/usuarios/${enc(id)}`, data),
    // Elimina la cuenta con todos sus datos (los pagos quedan sin datos personales).
    eliminarUsuario: (id) => del(`/panel/usuarios/${enc(id)}`),
    // Enlace para que la persona elija una contraseña nueva: { enviar: true } se lo manda por email.
    enlaceContrasena: (id, data) => post(`/panel/usuarios/${enc(id)}/restablecer`, data),
    // Cupos de un instructor: { curso, accion: 'agregar' | 'quitar', cantidad }
    cuposInstructor: (id, data) => post(`/panel/usuarios/${enc(id)}/cupos`, data),
    pagos: (opts) => get('/panel/pagos', opts),
  },
};
