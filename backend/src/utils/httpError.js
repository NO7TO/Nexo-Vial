const DEFAULT_CODES = {
  400: 'solicitud_invalida',
  401: 'no_autenticado',
  403: 'prohibido',
  404: 'no_encontrado',
  409: 'conflicto',
  413: 'demasiado_grande',
  429: 'demasiadas_solicitudes',
  500: 'error_interno',
  503: 'no_disponible',
};

export function defaultCode(status) {
  return DEFAULT_CODES[status] ?? (status >= 500 ? 'error_interno' : 'error');
}

/**
 * Error con estado HTTP y mensaje apto para mostrar al usuario.
 * `details`: errores por campo (se envían como `campos`); `extra`: datos que se agregan al error
 * (por ejemplo, el curso que hay que comprar).
 */
export class HttpError extends Error {
  constructor(status, message, { code, details, extra } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code ?? defaultCode(status);
    this.details = details;
    this.extra = extra;
  }
}
