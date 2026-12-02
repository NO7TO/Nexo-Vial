import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Acceso, User, Progreso, Pago } from '../src/models/index.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  registerAndLogin,
  createModulo,
  darAcceso,
  FRONTEND,
  DEFAULT_USER,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

describe('derechos RGPD: /api/account', () => {
  const { app } = makeApp();

  it('exporta los datos personales en JSON (sin el hash de la contraseña)', async () => {
    const { agent, user } = await registerAndLogin(app);
    await darAcceso(user, { dias: 30, origen: 'pago' });
    const res = await agent.get('/api/account/export');
    expect(res.status).toBe(200);
    expect(res.body.accesos).toEqual([expect.objectContaining({ curso: 'Curso de prueba', origen: 'pago' })]);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="nexovial-mis-datos.json"/);
    expect(res.body.usuario).toMatchObject({ email: DEFAULT_USER.email, nombre: DEFAULT_USER.nombre, rol: 'alumno' });
    expect(res.body).toHaveProperty('avance');
    expect(res.body).toHaveProperty('pagos');
    expect(JSON.stringify(res.body)).not.toMatch(/password_hash|\$2[aby]\$/);
  });

  it('permite corregir el nombre', async () => {
    const { agent } = await registerAndLogin(app);
    const res = await agent.patch('/api/account').send({ nombre: 'Ana María Pérez' });
    expect(res.body.user.nombre).toBe('Ana María Pérez');
  });

  it('elimina la cuenta solo con confirmación explícita (borra el avance y deja los pagos sin datos personales)', async () => {
    const modulo = await createModulo();
    const { agent, user } = await registerAndLogin(app);
    await Progreso.create({ usuario: user._id, modulo: modulo._id });
    await darAcceso(user);
    await Pago.create({
      usuario: user._id,
      email: user.email,
      concepto: 'Curso',
      monto: 2490,
      moneda: 'UYU',
      dias_acceso: 90,
      estado: 'aprobado',
    });

    expect((await agent.delete('/api/account').send({})).status).toBe(400);
    const res = await agent.delete('/api/account').send({ confirmacion: 'ELIMINAR' });
    expect(res.status).toBe(204);
    expect(await User.countDocuments()).toBe(0);
    expect(await Progreso.countDocuments()).toBe(0);
    expect(await Acceso.countDocuments()).toBe(0);
    expect(await Pago.findOne().lean()).toMatchObject({ usuario: null, email: null, monto: 2490 });
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  });

  it('requiere sesión', async () => {
    expect((await request(app).get('/api/account/export')).status).toBe(401);
  });
});

describe('seguridad HTTP', () => {
  const { app } = makeApp({ CORS_ORIGINS: 'https://www.nexovial.com' });

  it('cabeceras de helmet', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    const csp = res.headers['content-security-policy'];
    expect(csp).toMatch(/frame-src https:\/\/player\.mediadelivery\.net/);
    expect(csp).toMatch(/connect-src 'self' https:\/\/video\.bunnycdn\.com/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS con credenciales solo para los orígenes permitidos', async () => {
    const ok = await request(app).options('/api/auth/login').set('Origin', FRONTEND).set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe(FRONTEND);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');

    const extra = await request(app).get('/api/auth/me').set('Origin', 'https://www.nexovial.com');
    expect(extra.headers['access-control-allow-origin']).toBe('https://www.nexovial.com');

    const evil = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('bloquea POST desde orígenes no permitidos (CSRF)', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@a.com', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('origen_no_permitido');
  });

  it('errores en JSON uniforme', async () => {
    const parse = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(parse.status).toBe(400);
    expect(parse.body.error.code).toBe('json_invalido');

    const missing = await request(app).get('/api/no-existe');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('ruta_inexistente');
  });

  it('health check informa el estado de la base', async () => {
    expect((await request(app).get('/api/health')).body).toMatchObject({ status: 'ok', db: 'conectada' });
  });
});
