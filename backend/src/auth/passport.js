import { Passport } from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { CookieStateStore } from './cookieStateStore.js';

/**
 * Configura Passport con la estrategia de Google OAuth 2.0 (flujo authorization code + PKCE).
 * Devuelve null si faltan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET: la API funciona igual
 * con email y contraseña, y el botón de Google redirige con un aviso.
 */
export function createPassport({ config, userService, logger }) {
  if (!config.google.enabled) {
    logger?.warn('Google OAuth deshabilitado: faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET.');
    return null;
  }

  const passport = new Passport();
  const strategy = new GoogleStrategy(
    {
      clientID: config.google.clientId,
      clientSecret: config.google.clientSecret,
      callbackURL: config.google.callbackUrl,
      scope: ['openid', 'profile', 'email'],
      pkce: true,
      store: new CookieStateStore({
        secret: config.secret,
        secure: config.session.secure,
        sameSite: config.session.sameSite,
        domain: config.session.domain,
      }),
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        done(null, await userService.findOrCreateGoogleUser(profile));
      } catch (err) {
        done(err);
      }
    },
  );
  passport.use('google', strategy);
  return passport;
}
