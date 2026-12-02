import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Acceso, User } from '../src/models/index.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  registerAndLogin,
  DEFAULT_USER,
  getCookie,
  cursoDePrueba,
  darAcceso,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

describe('registro con email y contraseña', () => {
  const { app } = makeApp();

  it('crea el usuario como alumno, sin acceso a ningún curso hasta que lo compre, y abre la sesión', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...DEFAULT_USER, email: '  ANA@Example.com ' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      nombre: 'Ana Pérez',
      email: 'ana@example.com',
      proveedores: ['local'],
      activo: true,
      rol: 'alumno',
    });
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(res.body.cuenta).toEqual({ rol: 'alumno', activo: true, staff: false });

    const cookie = getCookie(res, 'nexovial_sesion');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const user = await User.findOne({ email: 'ana@example.com' }).select('+password_hash');
    expect(await Acceso.countDocuments({ usuario: user._id })).toBe(0);
    expect(user.password_hash).toMatch(/^\$2[aby]\$/);
    expect(user.privacidad.aceptada_en).toBeInstanceOf(Date);
  });

  it('ADMIN_EMAILS da el rol admin al registrarse (primer administrador sin terminal)', async () => {
    const { app: appAdmin } = makeApp({ ADMIN_EMAILS: 'otra@example.com, Ana@Example.com' });
    const res = await request(appAdmin).post('/api/auth/register').send(DEFAULT_USER);
    expect(res.body.user.rol).toBe('admin');
    expect(res.body.cuenta).toMatchObject({ rol: 'admin', staff: true });
  });

  it('ADMIN_EMAILS también se aplica a cuentas existentes al usar la sesión', async () => {
    const { agent } = await registerAndLogin(app);
    const { app: appAdmin } = makeApp({ ADMIN_EMAILS: DEFAULT_USER.email });
    const cookie = (await agent.post('/api/auth/login').send({ email: DEFAULT_USER.email, password: DEFAULT_USER.password })).headers[
      'set-cookie'
    ];
    const me = await request(appAdmin).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.user.rol).toBe('admin');
    expect((await User.findOne({ email: DEFAULT_USER.email })).rol).toBe('admin');
  });

  it('rechaza un email ya registrado', async () => {
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...DEFAULT_USER, email: 'ANA@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_en_uso');
  });

  it('valida los datos y exige aceptar la política de privacidad', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ nombre: 'A', email: 'no-es-email', password: '123', acepta_privacidad: false });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.campos).sort()).toEqual(['acepta_privacidad', 'email', 'nombre', 'password']);
  });

  it('no acepta operadores de MongoDB en lugar de strings', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: 'x' }, password: { $ne: 'x' } });
    expect(res.status).toBe(400);
  });
});

describe('login, sesión y logout', () => {
  const { app } = makeApp();

  it('login correcto, /me y logout', async () => {
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const agent = request.agent(app);

    const login = await agent.post('/api/auth/login').send({ email: DEFAULT_USER.email, password: DEFAULT_USER.password });
    expect(login.status).toBe(200);
    expect(login.body.cuenta).toMatchObject({ rol: 'alumno', staff: false });

    const me = await agent.get('/api/auth/me');
    expect(me.body.user.email).toBe(DEFAULT_USER.email);

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);
    expect((await agent.get('/api/auth/me')).body).toEqual({ user: null, cuenta: null });
  });

  it('contraseña incorrecta y email inexistente devuelven el mismo error', async () => {
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const bad = await request(app).post('/api/auth/login').send({ email: DEFAULT_USER.email, password: 'otra-clave' });
    const missing = await request(app).post('/api/auth/login').send({ email: 'nadie@example.com', password: 'otra-clave' });
    expect(bad.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(bad.body.error).toEqual(missing.body.error);
  });

  it('una cuenta creada con Google indica usar Google', async () => {
    await User.create({ nombre: 'G', email: 'g@example.com', google_id: 'g-1', proveedores: ['google'] });
    const res = await request(app).post('/api/auth/login').send({ email: 'g@example.com', password: 'cualquiera' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('usar_google');
  });

  it('con el acceso a un curso vencido puede ingresar, pero sin acceso a ese curso', async () => {
    const { user } = await registerAndLogin(app);
    await darAcceso(user, { dias: -1 });
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email: DEFAULT_USER.email, password: DEFAULT_USER.password });
    expect(res.status).toBe(200);
    expect(res.body.cuenta).toMatchObject({ activo: true });
    const curso = await cursoDePrueba();
    const acceso = (await agent.get('/api/access')).body.cursos.find((c) => c.curso.slug === curso.slug);
    expect(acceso).toMatchObject({ tiene_acceso: false, motivo: 'acceso_expirado' });
  });

  it('una cookie de sesión inválida se ignora y se borra', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'nexovial_sesion=token-falso');
    expect(res.body.user).toBeNull();
    expect(getCookie(res, 'nexovial_sesion')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('la sesión de un usuario eliminado deja de valer', async () => {
    const { agent, user } = await registerAndLogin(app);
    await User.deleteOne({ _id: user._id });
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  });
});

describe('rate limit por IP', () => {
  it('bloquea el login tras varios intentos fallidos (los exitosos no cuentan)', async () => {
    const { app } = makeApp({ AUTH_RATE_LIMIT_MAX: '3' });
    await request(app).post('/api/auth/register').send(DEFAULT_USER);
    const ok = { email: DEFAULT_USER.email, password: DEFAULT_USER.password };
    const bad = { email: DEFAULT_USER.email, password: 'mala-clave' };

    expect((await request(app).post('/api/auth/login').send(ok)).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await request(app).post('/api/auth/login').send(bad)).status).toBe(401);
    const blocked = await request(app).post('/api/auth/login').send(ok);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('demasiadas_solicitudes');
    expect(blocked.headers).toHaveProperty('ratelimit');
  });

  it('limita la cantidad total de pedidos a la API', async () => {
    const { app } = makeApp({ RATE_LIMIT_MAX: '5' });
    for (let i = 0; i < 5; i++) expect((await request(app).get('/api/auth/me')).status).toBe(200);
    expect((await request(app).get('/api/auth/me')).status).toBe(429);
    // El health check no está limitado.
    expect((await request(app).get('/api/health')).status).toBe(200);
  });

  it('limita los registros masivos', async () => {
    const { app } = makeApp({ AUTH_RATE_LIMIT_MAX: '2' });
    await request(app)
      .post('/api/auth/register')
      .send({ ...DEFAULT_USER, email: 'a1@example.com' });
    await request(app)
      .post('/api/auth/register')
      .send({ ...DEFAULT_USER, email: 'a2@example.com' });
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .send({ ...DEFAULT_USER, email: 'a3@example.com' })
      ).status,
    ).toBe(429);
  });
});
