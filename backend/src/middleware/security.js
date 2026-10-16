import { HttpError } from '../utils/httpError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defensa adicional contra CSRF: las peticiones que modifican datos y traen cabecera Origin
 * solo se aceptan desde los orígenes permitidos (el frontend) o desde la propia API.
 * Se suma a SameSite=Lax en la cookie de sesión y a CORS.
 */
export function originGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (!origin || allowed.has(origin) || origin === `${req.protocol}://${req.get('host')}`) return next();
    return next(new HttpError(403, 'Origen no permitido.', { code: 'origen_no_permitido' }));
  };
}

/** Las respuestas JSON con datos personales no deben quedar en cachés intermedias. */
export function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

/** Log de cada request sin querystring (los tokens de streaming viajan ahí) ni IPs. */
export function requestLogger(logger) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const path = req.originalUrl.split('?')[0];
      if (path === '/api/health') return;
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const line = `${req.method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms`;
      if (res.statusCode >= 500) logger.error(line);
      else if (path.endsWith('/stream')) logger.debug(line);
      else logger.info(line);
    });
    next();
  };
}
