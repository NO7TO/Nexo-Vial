import jwt from 'jsonwebtoken';
import { deriveKey } from '../utils/crypto.js';

const ISSUER = 'nexovial-api';
const SESSION_AUDIENCE = 'nexovial-web';
const STREAM_AUDIENCE = 'nexovial-stream';

/**
 * Tokens firmados (HS256) con claves derivadas del secreto maestro:
 * - sesión: va en una cookie httpOnly y dura SESSION_DAYS.
 * - streaming: corto, atado a un usuario y a un video; viaja en la URL del <video>.
 */
export function createTokenService(config) {
  const sessionKey = deriveKey(config.secret, 'session-jwt');
  const streamKey = deriveKey(config.secret, 'stream-jwt');

  return {
    signSession(user) {
      // `v`: versión de la sesión del usuario; al cambiar la contraseña sube y las sesiones viejas dejan de valer.
      return jwt.sign({ typ: 'session', v: user.sesion_version ?? 0 }, sessionKey, {
        algorithm: 'HS256',
        subject: String(user._id ?? user.id),
        issuer: ISSUER,
        audience: SESSION_AUDIENCE,
        expiresIn: `${config.session.days}d`,
      });
    },

    verifySession(token) {
      const payload = jwt.verify(token, sessionKey, { algorithms: ['HS256'], issuer: ISSUER, audience: SESSION_AUDIENCE });
      if (payload.typ !== 'session') throw new Error('Tipo de token inválido');
      return payload;
    },

    signStream({ userId, videoId, expiresAt }) {
      return jwt.sign({ typ: 'stream', vid: String(videoId), exp: Math.floor(expiresAt.getTime() / 1000) }, streamKey, {
        algorithm: 'HS256',
        subject: String(userId),
        issuer: ISSUER,
        audience: STREAM_AUDIENCE,
      });
    },

    verifyStream(token, videoId) {
      const payload = jwt.verify(token, streamKey, { algorithms: ['HS256'], issuer: ISSUER, audience: STREAM_AUDIENCE });
      if (payload.typ !== 'stream' || payload.vid !== String(videoId)) throw new Error('El token no corresponde a este video');
      return payload;
    },
  };
}
