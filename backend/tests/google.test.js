import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { User } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { createPassport } from '../src/auth/passport.js';
import { createUserService } from '../src/services/user.service.js';
import { DAY_MS } from '../src/utils/dates.js';
import { connectTestDb, disconnectTestDb, clearDb, testConfig, FRONTEND, getCookie, DEFAULT_USER } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: 'cliente-de-prueba.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'secreto-de-prueba',
  GOOGLE_CALLBACK_URL: 'http://localhost:5173/api/auth/google/callback',
};

/**
 * Crea la app con la estrategia real de Passport, reemplazando solo las llamadas de red a Google
 * (canje del code por tokens y lectura del perfil).
 */
function setup(profile) {
  const config = testConfig(GOOGLE_ENV);
  const passport = createPassport({ config, userService: createUserService(config) });
  const strategy = passport._strategy('google');
  const calls = [];
  strategy._oauth2.getOAuthAccessToken = (code, params, cb) => {
    calls.push({ code, params });
    cb(null, 'access-token', 'refresh-token', {});
  };
  strategy.userProfile = (_token, done) => done(null, profile);
  return { app: createApp(config, { passport }), calls };
}

const perfil = (data = {}) => ({
  id: 'google-123',
  displayName: 'Lucía Gómez',
  emails: [{ value: 'lucia@gmail.com', verified: true }],
  ...data,
});

async function startFlow(agent) {
  const res = await agent.get('/api/auth/google');
  expect(res.status).toBe(302);
  const location = new URL(res.headers.location);
  return { res, location, state: location.searchParams.get('state') };
}

describe('Google OAuth con Passport', () => {
  it('redirige a Google con client_id, state y PKCE', async () => {
    const { app } = setup(perfil());
    const { res, location, state } = await startFlow(request.agent(app));

    expect(location.origin).toBe('https://accounts.google.com');
    expect(location.searchParams.get('client_id')).toBe(GOOGLE_ENV.GOOGLE_CLIENT_ID);
    expect(location.searchParams.get('redirect_uri')).toBe(GOOGLE_ENV.GOOGLE_CALLBACK_URL);
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(location.searchParams.get('scope')).toBe('openid profile email');
    expect(location.searchParams.get('prompt')).toBe('select_account');
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('code_challenge')).toBeTruthy();
    expect(state).toHaveLength(32);
    expect(getCookie(res, 'nexovial_oauth')).toMatch(/HttpOnly/i);
  });

  it('callback: crea el usuario (alumno, sin compra todavía), abre sesión y vuelve al panel', async () => {
    const { app, calls } = setup(perfil());
    const agent = request.agent(app);
    const { location, state } = await startFlow(agent);

    const cb = await agent.get(`/api/auth/google/callback?code=codigo-123&state=${state}`);
    expect(cb.status).toBe(302);
    expect(cb.headers.location).toBe(`${FRONTEND}/app`);
    expect(getCookie(cb, 'nexovial_sesion')).toBeTruthy();

    // PKCE: el code_verifier enviado a Google corresponde al code_challenge inicial.
    expect(calls[0].code).toBe('codigo-123');
    const challenge = crypto.createHash('sha256').update(calls[0].params.code_verifier).digest('base64url');
    expect(challenge).toBe(location.searchParams.get('code_challenge'));

    const me = await agent.get('/api/auth/me');
    expect(me.body.user).toMatchObject({ nombre: 'Lucía Gómez', email: 'lucia@gmail.com', proveedores: ['google'], rol: 'alumno' });
    expect(me.body.acceso).toMatchObject({ tiene_acceso: false, motivo: 'sin_compra' });

    const user = await User.findOne({ google_id: 'google-123' });
    expect(user.fecha_expiracion).toBeNull();
  });

  it('un segundo ingreso reutiliza la misma cuenta (no cambia el acceso comprado)', async () => {
    const { app } = setup(perfil());
    const first = request.agent(app);
    const s1 = await startFlow(first);
    await first.get(`/api/auth/google/callback?code=c1&state=${s1.state}`);
    const original = new Date(Date.now() + 30 * DAY_MS);
    await User.updateOne({ google_id: 'google-123' }, { $set: { fecha_expiracion: original } });

    const second = request.agent(app);
    const s2 = await startFlow(second);
    await second.get(`/api/auth/google/callback?code=c2&state=${s2.state}`);
    expect(await User.countDocuments()).toBe(1);
    expect((await User.findOne({ google_id: 'google-123' })).fecha_expiracion).toEqual(original);
  });

  it('vincula una cuenta existente con el mismo email verificado', async () => {
    const { app } = setup(perfil({ emails: [{ value: DEFAULT_USER.email, verified: true }] }));
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const agent = request.agent(app);
    const { state } = await startFlow(agent);
    const cb = await agent.get(`/api/auth/google/callback?code=c&state=${state}`);
    expect(cb.headers.location).toBe(`${FRONTEND}/app`);
    const user = await User.findOne({ email: DEFAULT_USER.email });
    expect(user.google_id).toBe('google-123');
    expect(user.proveedores).toEqual(['local', 'google']);
  });

  it('no vincula si Google no verificó el email', async () => {
    const { app } = setup(perfil({ emails: [{ value: DEFAULT_USER.email, verified: false }] }));
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const agent = request.agent(app);
    const { state } = await startFlow(agent);
    const cb = await agent.get(`/api/auth/google/callback?code=c&state=${state}`);
    expect(cb.headers.location).toBe(`${FRONTEND}/ingresar?error=google_email`);
    expect((await User.findOne({ email: DEFAULT_USER.email })).google_id).toBeUndefined();
  });

  it('rechaza un state que no coincide (protección CSRF)', async () => {
    const { app, calls } = setup(perfil());
    const agent = request.agent(app);
    await startFlow(agent);
    const cb = await agent.get('/api/auth/google/callback?code=c&state=otro-state');
    expect(cb.headers.location).toBe(`${FRONTEND}/ingresar?error=google_cancelado`);
    expect(calls).toHaveLength(0);
    expect(await User.countDocuments()).toBe(0);
  });

  it('rechaza el callback sin la cookie del inicio del flujo', async () => {
    const { app } = setup(perfil());
    const { state } = await startFlow(request.agent(app));
    const cb = await request(app).get(`/api/auth/google/callback?code=c&state=${state}`);
    expect(cb.headers.location).toBe(`${FRONTEND}/ingresar?error=google_cancelado`);
  });

  it('si el usuario cancela en Google vuelve al login con aviso', async () => {
    const { app } = setup(perfil());
    const cb = await request(app).get('/api/auth/google/callback?error=access_denied');
    expect(cb.headers.location).toBe(`${FRONTEND}/ingresar?error=google_cancelado`);
  });

  it('sin credenciales configuradas, el botón redirige con aviso', async () => {
    const config = testConfig();
    const app = createApp(config);
    const res = await request(app).get('/api/auth/google');
    expect(res.headers.location).toBe(`${FRONTEND}/ingresar?error=google_no_disponible`);
  });
});
