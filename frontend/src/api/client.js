// Cliente de la API. La sesión viaja en una cookie httpOnly: el JS nunca ve el token.
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, code, message, campos) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.campos = campos;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'sin_conexion', 'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.');
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? 'Ocurrió un error inesperado. Intentá de nuevo.', e?.campos);
  }
  return data;
}

export const api = {
  googleLoginUrl: `${API_URL}/auth/google`,

  me: (opts) => request('/auth/me', opts),
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST' }),

  // checkAccess general y por video
  access: (opts) => request('/access', opts),
  videoAccess: (id, opts) => request(`/access/videos/${encodeURIComponent(id)}`, opts),

  videos: (opts) => request('/videos', opts),
  video: (id, opts) => request(`/videos/${encodeURIComponent(id)}`, opts),

  updateAccount: (data) => request('/account', { method: 'PATCH', body: data }),
  deleteAccount: () => request('/account', { method: 'DELETE', body: { confirmacion: 'ELIMINAR' } }),
  exportAccount: () => request('/account/export'),
};
