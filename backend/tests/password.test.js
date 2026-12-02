import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { User } from '../src/models/index.js';
import { createEmailService, resetPasswordEmail } from '../src/services/email.service.js';
import { loadConfig } from '../src/config/env.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  testConfig,
  registerAndLogin,
  createUser,
  agentAs,
  getCookie,
  DEFAULT_USER,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

function fakeMailer() {
  const enviados = [];
  return { enabled: true, enviados, send: async (m) => void enviados.push(m) };
}
// El token viaja en el fragmento del enlace (#token=…), nunca en la querystring.
const tokenDeUrl = (url) => new URLSearchParams(new URL(url).hash.slice(1)).get('token');
const tokenDe = (email) => tokenDeUrl(email.text.match(/https?:\/\/\S+/)[0]);
const verificar = (app, token) => request(app).post('/api/auth/restablecer/verificar').send({ token });
const NUEVA = 'clave-nueva-2026';

describe('¿Olvidaste tu contraseña?', () => {
  it('manda un enlace de un solo uso para elegir una contraseña nueva, y quien lo usa queda adentro', async () => {
    const mailer = fakeMailer();
    const { app } = makeApp({}, { mailer });
    await registerAndLogin(app);

    const pedido = await request(app).post('/api/auth/olvide').send({ email: '  ANA@example.com ' });
    expect(pedido.status).toBe(200);
    expect(pedido.body).toEqual({ ok: true, minutos: 60 });
    await expect.poll(() => mailer.enviados.length).toBe(1);
    const email = mailer.enviados[0];
    expect(email).toMatchObject({ to: DEFAULT_USER.email, subject: 'Restablecé tu contraseña de Nexo Vial' });
    expect(email.text).toContain('vence en 1 hora');
    expect(email.html).toContain('Elegir una contraseña nueva');
    const token = tokenDe(email);
    expect(email.text).toContain(`http://localhost:5173/restablecer#token=${token}`);

    // En la base queda solo el hash del token.
    const guardado = await User.findOne({ email: DEFAULT_USER.email }).select('+reset.hash').lean();
    expect(guardado.reset.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(guardado)).not.toContain(token);

    expect((await verificar(app, token)).body).toEqual({
      valido: true,
      email: DEFAULT_USER.email,
      nombre: DEFAULT_USER.nombre,
      activacion: false,
      requiere_privacidad: false,
      instructor: null,
    });
    const agent = request.agent(app);
    const ok = await agent.post('/api/auth/restablecer').send({ token, password: NUEVA });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ user: { email: DEFAULT_USER.email }, cuenta: { rol: 'alumno' } });
    expect(getCookie(ok, 'nexovial_sesion')).toBeTruthy();
    expect((await agent.get('/api/auth/me')).body.user.email).toBe(DEFAULT_USER.email);

    // Un solo uso.
    const otra = await request(app).post('/api/auth/restablecer').send({ token, password: 'otra-clave-2026' });
    expect(otra.body.error.code).toBe('enlace_invalido');
    expect((await verificar(app, token)).body).toEqual({ valido: false });

    // Vale la nueva, no la anterior.
    const login = (password) => request(app).post('/api/auth/login').send({ email: DEFAULT_USER.email, password });
    expect((await login(DEFAULT_USER.password)).status).toBe(401);
    expect((await login(NUEVA)).status).toBe(200);
  });

  it('responde igual exista o no la cuenta y no manda más de un email por minuto', async () => {
    const mailer = fakeMailer();
    const { app } = makeApp({}, { mailer });
    await registerAndLogin(app);
    const noExiste = await request(app).post('/api/auth/olvide').send({ email: 'nadie@example.com' });
    const existe = await request(app).post('/api/auth/olvide').send({ email: DEFAULT_USER.email });
    expect(noExiste.status).toBe(200);
    expect(noExiste.body).toEqual(existe.body);
    await expect.poll(() => mailer.enviados.length).toBe(1);
    await request(app).post('/api/auth/olvide').send({ email: DEFAULT_USER.email });
    await new Promise((r) => setTimeout(r, 100));
    expect(mailer.enviados).toHaveLength(1);
  });

  it('cierra las sesiones abiertas en otros dispositivos', async () => {
    const mailer = fakeMailer();
    const { app } = makeApp({}, { mailer });
    const { agent: otroDispositivo } = await registerAndLogin(app);
    expect((await otroDispositivo.get('/api/auth/me')).body.user).not.toBeNull();

    await request(app).post('/api/auth/olvide').send({ email: DEFAULT_USER.email });
    await expect.poll(() => mailer.enviados.length).toBe(1);
    await request(app)
      .post('/api/auth/restablecer')
      .send({ token: tokenDe(mailer.enviados[0]), password: NUEVA });

    const me = await otroDispositivo.get('/api/auth/me');
    expect(me.body.user).toBeNull();
    expect(getCookie(me, 'nexovial_sesion')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('los enlaces vencen', async () => {
    const mailer = fakeMailer();
    const { app } = makeApp({}, { mailer });
    await registerAndLogin(app);
    await request(app).post('/api/auth/olvide').send({ email: DEFAULT_USER.email });
    await expect.poll(() => mailer.enviados.length).toBe(1);
    await User.updateOne({ email: DEFAULT_USER.email }, { $set: { 'reset.expira': new Date(Date.now() - 1000) } });
    const res = await request(app)
      .post('/api/auth/restablecer')
      .send({ token: tokenDe(mailer.enviados[0]), password: NUEVA });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('enlace_invalido');
  });

  it('valida la contraseña nueva y rechaza tokens con otro formato', async () => {
    const { app } = makeApp({}, { mailer: fakeMailer() });
    const corta = await request(app)
      .post('/api/auth/restablecer')
      .send({ token: 'x'.repeat(43), password: '123' });
    expect(corta.status).toBe(400);
    expect(corta.body.error.campos).toHaveProperty('password');
    expect((await verificar(app, { $ne: 'x' })).status).toBe(400);
    expect((await verificar(app, 'x'.repeat(43))).body).toEqual({ valido: false });
    // La API vieja (token en la URL) ya no existe.
    expect((await request(app).get(`/api/auth/restablecer?token=${'x'.repeat(43)}`)).status).toBe(404);
    expect((await request(app).post('/api/auth/restablecer').send({ token: 'abc', password: NUEVA })).body.error.code).toBe(
      'enlace_invalido',
    );
  });

  it('una cuenta creada con Google puede crearse una contraseña con el enlace', async () => {
    const mailer = fakeMailer();
    const { app } = makeApp({}, { mailer });
    await User.create({
      nombre: 'Gabi',
      email: 'g@example.com',
      google_id: 'g-1',
      proveedores: ['google'],
      privacidad: { version: 'test', aceptada_en: new Date() },
    });
    await request(app).post('/api/auth/olvide').send({ email: 'g@example.com' });
    await expect.poll(() => mailer.enviados.length).toBe(1);
    await request(app)
      .post('/api/auth/restablecer')
      .send({ token: tokenDe(mailer.enviados[0]), password: NUEVA });
    expect((await User.findOne({ email: 'g@example.com' })).proveedores).toEqual(['google', 'local']);
    expect((await request(app).post('/api/auth/login').send({ email: 'g@example.com', password: NUEVA })).status).toBe(200);
  });

  it('sin el envío de emails configurado avisa que hay que escribir', async () => {
    const { app } = makeApp();
    const res = await request(app).post('/api/auth/olvide').send({ email: DEFAULT_USER.email });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('email_no_configurado');
  });
});

describe('cambiar la contraseña en Mi cuenta', () => {
  it('pide la actual, la cambia, mantiene esta sesión y cierra las demás', async () => {
    const { app } = makeApp();
    const { agent } = await registerAndLogin(app);
    const otro = request.agent(app);
    await otro.post('/api/auth/login').send({ email: DEFAULT_USER.email, password: DEFAULT_USER.password });

    const mal = await agent.post('/api/account/contrasena').send({ actual: 'no-es-esta', nueva: NUEVA });
    expect(mal.status).toBe(400);
    expect(mal.body.error).toMatchObject({ code: 'contrasena_incorrecta', campos: { actual: [expect.any(String)] } });
    expect((await agent.post('/api/account/contrasena').send({ nueva: NUEVA })).status).toBe(400);

    const ok = await agent.post('/api/account/contrasena').send({ actual: DEFAULT_USER.password, nueva: NUEVA });
    expect(ok.status).toBe(200);
    expect((await agent.get('/api/auth/me')).body.user).not.toBeNull();
    expect((await otro.get('/api/auth/me')).body.user).toBeNull();
    expect((await request(app).post('/api/auth/login').send({ email: DEFAULT_USER.email, password: NUEVA })).status).toBe(200);
  });

  it('una cuenta de Google crea su contraseña sin la actual', async () => {
    const { app, config } = makeApp();
    const user = await User.create({ nombre: 'Gabi', email: 'g@example.com', google_id: 'g-1', proveedores: ['google'] });
    const res = await agentAs(app, config, user).post('/api/account/contrasena').send({ nueva: NUEVA });
    expect(res.status).toBe(200);
    expect(res.body.user.proveedores).toEqual(['google', 'local']);
  });

  it('requiere sesión', async () => {
    const { app } = makeApp();
    expect((await request(app).post('/api/account/contrasena').send({ nueva: NUEVA })).status).toBe(401);
  });
});

describe('panel: enlace para restablecer la contraseña', () => {
  it('un admin genera el enlace (24 horas) o lo manda por email; un editor o un instructor no pueden', async () => {
    const mailer = fakeMailer();
    const { app, config } = makeApp({}, { mailer });
    const alumno = await createUser({ email: 'lucia@example.com', nombre: 'Lucía' });
    const admin = agentAs(app, config, await createUser({ rol: 'admin', acceso: false }));
    const editor = agentAs(app, config, await createUser({ rol: 'editor', acceso: false }));
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));

    expect((await editor.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({})).status).toBe(403);
    expect((await instructor.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({})).status).toBe(403);

    const generado = await admin.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({});
    expect(generado.status).toBe(200);
    expect(generado.body.url).toMatch(/^http:\/\/localhost:5173\/restablecer#token=[A-Za-z0-9_-]{43}$/);
    const horas = (new Date(generado.body.expira_en) - Date.now()) / 3_600_000;
    expect(horas).toBeGreaterThan(23.9);
    expect(mailer.enviados).toHaveLength(0);

    const token = tokenDeUrl(generado.body.url);
    expect((await request(app).post('/api/auth/restablecer').send({ token, password: NUEVA })).status).toBe(200);

    const enviado = await admin.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({ enviar: true });
    expect(enviado.body).toMatchObject({ enviado: true, email: 'lucia@example.com' });
    expect(mailer.enviados[0]).toMatchObject({ to: 'lucia@example.com' });
    expect(mailer.enviados[0].text).toContain('vence en 24 horas');

    const ficha = await admin.get(`/api/panel/alumnos/${alumno.id}`);
    expect(ficha.body.email_habilitado).toBe(true);
  });

  it('sin emails configurados, enviar avisa y generar el enlace sigue funcionando', async () => {
    const { app, config } = makeApp();
    const alumno = await createUser();
    const admin = agentAs(app, config, await createUser({ rol: 'admin', acceso: false }));
    expect((await admin.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({ enviar: true })).body.error.code).toBe(
      'email_no_configurado',
    );
    expect((await admin.post(`/api/panel/usuarios/${alumno.id}/restablecer`).send({})).body.url).toBeTruthy();
    expect((await admin.get('/api/panel/resumen')).body.integraciones.email).toBe(false);
  });
});

describe('envío de emails', () => {
  it('el email escapa los datos y dice cuánto dura el enlace', () => {
    const e = resetPasswordEmail({ nombre: '<b>Ana</b> Pérez', url: 'https://nexovial.site/restablecer#token=abc&x=1', minutos: 60 });
    expect(e.html).not.toContain('<b>Ana');
    expect(e.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    expect(e.html).toContain('token=abc&amp;x=1');
    expect(e.text).toContain('vence en 1 hora');
    expect(resetPasswordEmail({ nombre: 'Ana', url: 'u', minutos: 90 }).text).toContain('90 minutos');
  });

  it('con SMTP usa el remitente configurado; en desarrollo puede ir al log, en producción nunca', async () => {
    const enviados = [];
    const smtp = createEmailService(testConfig({ EMAIL_FROM: 'Nexo Vial <no-responder@nexovial.site>' }), {
      transport: { sendMail: async (m) => enviados.push(m) },
    });
    await smtp.send({ to: 'a@b.com', subject: 's', text: 't', html: 'h' });
    expect(enviados[0]).toMatchObject({ from: 'Nexo Vial <no-responder@nexovial.site>', to: 'a@b.com' });

    const logger = { info: vi.fn() };
    const dev = createEmailService(testConfig({ EMAIL_LOG: 'true' }), { logger });
    expect(dev.enabled).toBe(true);
    await dev.send({ to: 'a@b.com', subject: 's', text: 'enlace' });
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('no se envió'), expect.objectContaining({ text: 'enlace' }));

    const prod = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), EMAIL_LOG: 'true' }, { warn: null });
    expect(prod.email.log).toBe(false);
    expect(createEmailService(prod).enabled).toBe(false);

    const hostinger = loadConfig(
      { SMTP_HOST: 'smtp.hostinger.com', SMTP_USER: 'no-responder@nexovial.site', SMTP_PASS: 'x' },
      { warn: null },
    );
    expect(hostinger.email).toMatchObject({
      smtpEnabled: true,
      from: 'Nexo Vial <no-responder@nexovial.site>',
      smtp: { port: 465, secure: true },
    });
  });
});
