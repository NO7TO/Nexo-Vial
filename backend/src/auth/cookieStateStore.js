import crypto from 'node:crypto';
import { deriveKey, seal, unseal, safeEqual } from '../utils/crypto.js';

const TEN_MINUTES = 10 * 60 * 1000;

/**
 * Almacén del parámetro `state` (y del code_verifier de PKCE) de OAuth en una cookie
 * cifrada de corta duración. Evita depender de sesiones en servidor, así la API sigue
 * siendo stateless y escala horizontalmente.
 *
 * passport-oauth2 detecta la firma por cantidad de argumentos:
 *   store(req, verifier, state, meta, callback)  -> 5 argumentos (soporta PKCE)
 *   verify(req, providedState, callback)         -> 3 argumentos
 */
export class CookieStateStore {
  constructor({ secret, secure, sameSite = 'lax', cookieName = 'nexovial_oauth', maxAgeMs = TEN_MINUTES, domain }) {
    this.key = deriveKey(secret, 'oauth-state-cookie');
    this.cookieName = cookieName;
    this.maxAgeMs = maxAgeMs;
    // SameSite=Lax: la cookie viaja en la redirección GET de vuelta desde accounts.google.com.
    this.cookieOptions = {
      httpOnly: true,
      secure,
      sameSite: sameSite === 'strict' ? 'lax' : sameSite,
      path: '/',
      ...(domain ? { domain } : {}),
    };
  }

  store(req, verifier, _state, _meta, callback) {
    const handle = crypto.randomBytes(24).toString('base64url');
    const value = seal({ h: handle, v: verifier ?? null, t: Date.now() }, this.key);
    req.res.cookie(this.cookieName, value, { ...this.cookieOptions, maxAge: this.maxAgeMs });
    callback(null, handle);
  }

  verify(req, providedState, callback) {
    const raw = req.cookies?.[this.cookieName];
    req.res.clearCookie(this.cookieName, this.cookieOptions);
    const data = raw ? unseal(raw, this.key) : null;

    if (!data || Date.now() - data.t > this.maxAgeMs || !safeEqual(data.h, providedState)) {
      return callback(null, false, { message: 'La solicitud de inicio de sesión venció o no es válida. Probá de nuevo.' });
    }
    // Con PKCE, passport espera recibir el code_verifier como segundo argumento.
    return callback(null, data.v ?? true);
  }
}
