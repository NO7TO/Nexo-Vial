import { User } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { clearSessionCookie } from '../auth/cookies.js';
import { applyAdminBootstrap } from '../services/roles.service.js';

/** Lee la cookie de sesión y, si es válida, carga el usuario en req.user. */
export function authenticate({ config, tokens, logger }) {
  return async (req, res, next) => {
    const token = req.cookies?.[config.session.cookieName];
    if (!token) return next();
    try {
      const payload = tokens.verifySession(token);
      const user = await User.findById(payload.sub);
      // Sesión abierta antes de un cambio de contraseña: ya no vale.
      if (user && (payload.v ?? 0) === (user.sesion_version ?? 0)) {
        await applyAdminBootstrap(user, config).catch((err) => logger?.warn('No se pudo aplicar ADMIN_EMAILS', { err }));
        req.user = user;
      } else {
        clearSessionCookie(res, config);
      }
    } catch {
      clearSessionCookie(res, config);
    }
    return next();
  };
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Necesitás iniciar sesión.', { code: 'no_autenticado' }));
  return next();
}

/** Restringe la ruta a ciertos roles (siempre después de requireAuth o en su lugar). */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Necesitás iniciar sesión.', { code: 'no_autenticado' }));
    if (!roles.includes(req.user.rol)) {
      return next(new HttpError(403, 'No tenés permiso para hacer esto.', { code: 'sin_permiso' }));
    }
    return next();
  };
}
