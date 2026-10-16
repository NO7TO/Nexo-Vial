import { describe, it, expect } from 'vitest';
import { checkUserAccess, checkVideoAccess, MOTIVO } from '../src/services/access.service.js';
import { addDays, daysUntil, DAY_MS } from '../src/utils/dates.js';
import { deriveKey, seal, unseal } from '../src/utils/crypto.js';
import { createTokenService } from '../src/services/token.service.js';
import { loadConfig } from '../src/config/env.js';
import { testConfig } from './helpers.js';

const NOW = new Date('2026-10-15T12:00:00Z');
const user = (data = {}) => ({ _id: 'u1', activo: true, rol: 'usuario', fecha_expiracion: addDays(NOW, 90), ...data });

describe('checkUserAccess (checkAccess)', () => {
  it('da acceso si la fecha actual es anterior a fecha_expiracion', () => {
    const r = checkUserAccess(user(), NOW);
    expect(r.tiene_acceso).toBe(true);
    expect(r.motivo).toBe(MOTIVO.ACTIVO);
    expect(r.dias_restantes).toBe(90);
  });

  it('niega el acceso justo en la fecha de expiración (fecha actual < fecha_expiracion es estricto)', () => {
    const r = checkUserAccess(user({ fecha_expiracion: NOW }), NOW);
    expect(r.tiene_acceso).toBe(false);
    expect(r.motivo).toBe(MOTIVO.EXPIRADO);
    expect(r.dias_restantes).toBe(0);
  });

  it('niega el acceso a usuarios vencidos aunque la tarea nocturna aún no los haya desactivado', () => {
    const r = checkUserAccess(user({ fecha_expiracion: addDays(NOW, -1), activo: true }), NOW);
    expect(r).toMatchObject({ tiene_acceso: false, motivo: MOTIVO.EXPIRADO });
  });

  it('niega el acceso a usuarios desactivados manualmente', () => {
    expect(checkUserAccess(user({ activo: false }), NOW)).toMatchObject({ tiene_acceso: false, motivo: MOTIVO.INACTIVO });
  });

  it('los administradores no vencen', () => {
    expect(checkUserAccess(user({ rol: 'admin', fecha_expiracion: addDays(NOW, -30) }), NOW).tiene_acceso).toBe(true);
  });

  it('cuenta los días restantes redondeando hacia arriba', () => {
    expect(checkUserAccess(user({ fecha_expiracion: new Date(NOW.getTime() + 3 * 3600_000) }), NOW).dias_restantes).toBe(1);
  });
});

describe('checkVideoAccess', () => {
  const general = { _id: 'v1', acceso: 'general' };
  const restringido = { _id: 'v2', acceso: 'restringido' };

  it('video general: alcanza con el acceso vigente', () => {
    expect(checkVideoAccess({ user: user(), video: general, now: NOW }).tiene_acceso).toBe(true);
  });

  it('video restringido sin permiso', () => {
    expect(checkVideoAccess({ user: user(), video: restringido, now: NOW })).toMatchObject({
      tiene_acceso: false,
      motivo: MOTIVO.PERMISO_REQUERIDO,
    });
  });

  it('video restringido con permiso vigente y con permiso vencido', () => {
    expect(checkVideoAccess({ user: user(), video: restringido, permiso: { expira_en: null }, now: NOW }).tiene_acceso).toBe(true);
    expect(checkVideoAccess({ user: user(), video: restringido, permiso: { expira_en: addDays(NOW, -1) }, now: NOW })).toMatchObject({
      tiene_acceso: false,
      motivo: MOTIVO.PERMISO_VENCIDO,
    });
  });

  it('un permiso no habilita a un usuario vencido', () => {
    const r = checkVideoAccess({ user: user({ fecha_expiracion: addDays(NOW, -1) }), video: restringido, permiso: {}, now: NOW });
    expect(r).toMatchObject({ tiene_acceso: false, motivo: MOTIVO.EXPIRADO, video_id: 'v2' });
  });
});

describe('fechas', () => {
  it('addDays y daysUntil', () => {
    expect(addDays(NOW, 90).getTime() - NOW.getTime()).toBe(90 * DAY_MS);
    expect(daysUntil(addDays(NOW, 2), NOW)).toBe(2);
    expect(daysUntil(addDays(NOW, -2), NOW)).toBe(0);
  });
});

describe('cookie cifrada', () => {
  const key = deriveKey('x'.repeat(40), 'test');
  it('cifra y descifra', () => {
    expect(unseal(seal({ a: 1 }, key), key)).toEqual({ a: 1 });
  });
  it('rechaza valores alterados o con otra clave', () => {
    const value = seal({ a: 1 }, key);
    const altered = `${value.slice(0, -2)}${value.slice(-2) === 'AA' ? 'BB' : 'AA'}`;
    expect(unseal(altered, key)).toBeNull();
    expect(unseal(value, deriveKey('y'.repeat(40), 'test'))).toBeNull();
    expect(unseal('basura', key)).toBeNull();
  });
});

describe('tokens', () => {
  const tokens = createTokenService(testConfig());

  it('un token de streaming no sirve como sesión ni para otro video', () => {
    const stream = tokens.signStream({ userId: 'u1', videoId: 'v1', expiresAt: new Date(Date.now() + 60_000) });
    expect(() => tokens.verifySession(stream)).toThrow();
    expect(() => tokens.verifyStream(stream, 'v2')).toThrow();
    expect(tokens.verifyStream(stream, 'v1').sub).toBe('u1');
  });

  it('un token de streaming vencido se rechaza', () => {
    const stream = tokens.signStream({ userId: 'u1', videoId: 'v1', expiresAt: new Date(Date.now() - 1000) });
    expect(() => tokens.verifyStream(stream, 'v1')).toThrow(/expired/);
  });

  it('la sesión lleva el id del usuario', () => {
    expect(tokens.verifySession(tokens.signSession({ _id: 'abc' })).sub).toBe('abc');
  });
});

describe('configuración', () => {
  it('en producción exige JWT_SECRET', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' }, { warn: null })).toThrow(/JWT_SECRET/);
  });

  it('valores por defecto: 90 días, 03:00 America/Montevideo, cookies Lax', () => {
    const c = testConfig();
    expect(c.accessDays).toBe(90);
    expect(c.cron).toMatchObject({ schedule: '0 3 * * *', timezone: 'America/Montevideo' });
    expect(c.session.sameSite).toBe('lax');
    expect(c.allowedOrigins).toEqual(['http://localhost:5173']);
  });

  it('SameSite=None obliga a usar cookies Secure', () => {
    expect(testConfig({ COOKIE_SAMESITE: 'none' }).session.secure).toBe(true);
  });

  it('el callback de Google se deriva de PUBLIC_API_URL', () => {
    expect(testConfig({ PUBLIC_API_URL: 'https://api.sacsevi.com/' }).google.callbackUrl).toBe(
      'https://api.sacsevi.com/api/auth/google/callback',
    );
  });

  it('S3 exige bucket', () => {
    expect(() => testConfig({ STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET/);
  });

  it('en Render, con STATIC_DIR y sin FRONTEND_URL, usa la URL pública del servicio', () => {
    const render = { STATIC_DIR: '../frontend/dist', RENDER_EXTERNAL_URL: 'https://sacsevi.onrender.com' };
    const c = testConfig({ ...render, FRONTEND_URL: '' });
    expect(c.frontendUrl).toBe('https://sacsevi.onrender.com');
    expect(c.allowedOrigins).toEqual(['https://sacsevi.onrender.com']);
    expect(c.google.callbackUrl).toBe('https://sacsevi.onrender.com/api/auth/google/callback');

    // Una FRONTEND_URL explícita (p. ej. el dominio propio) tiene prioridad
    expect(testConfig({ ...render, FRONTEND_URL: 'https://sacsevi.com' }).frontendUrl).toBe('https://sacsevi.com');
    // Sin STATIC_DIR (frontend en otro servicio) no se adivina nada
    expect(testConfig({ RENDER_EXTERNAL_URL: render.RENDER_EXTERNAL_URL, FRONTEND_URL: undefined }).frontendUrl).toBe('http://localhost:5173');
  });
});
