import { User } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { clearSessionCookie } from '../auth/cookies.js';

/** Lee la cookie de sesión y, si es válida, carga el usuario en req.user. */
export function authenticate({ config, tokens }) {
  return async (req, res, next) => {
    const token = req.cookies?.[config.session.cookieName];
    if (!token) return next();
    try {
      const payload = tokens.verifySession(token);
      const user = await User.findById(payload.sub);
      if (user) req.user = user;
      else clearSessionCookie(res, config);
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
