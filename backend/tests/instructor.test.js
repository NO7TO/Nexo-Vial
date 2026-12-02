import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { Acceso, Cupo, Pago, Progreso, User, Vinculo } from '../src/models/index.js';
import { createMercadoPagoService } from '../src/services/mercadopago.service.js';
import { runMigrations } from '../src/services/migrations.js';
import { DAY_MS } from '../src/utils/dates.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  testConfig,
  createUser,
  createCurso,
  createModulo,
  cursoDePrueba,
  darAcceso,
  agentAs,
  getCookie,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const ENV = { MP_ACCESS_TOKEN: 'APP_USR-token-de-prueba', MP_WEBHOOK_SECRET: 'secreto-webhook', FRONTEND_URL: 'https://nexovial.example' };

function fakeMailer() {
  const enviados = [];
  return { enabled: true, enviados, send: async (m) => void enviados.push(m) };
}

/** Mercado Pago simulado: guarda las preferencias y responde los pagos cargados en `pagos`. */
function fakeMercadoPago() {
  const preferencias = [];
  const pagos = new Map();
  const fetchImpl = async (url, opts = {}) => {
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (url.endsWith('/checkout/preferences')) {
      preferencias.push(JSON.parse(opts.body));
      return json({ id: `pref-${preferencias.length}`, init_point: `https://mp.example/checkout?pref=${preferencias.length}` });
    }
    const pago = url.match(/\/v1\/payments\/(\d+)$/);
    if (pago) return pagos.has(pago[1]) ? json(pagos.get(pago[1])) : json({ message: 'not found' }, 404);
    if (url.includes('/v1/payments/search')) {
      const ref = new URL(url).searchParams.get('external_reference');
      return json({ results: [...pagos.values()].filter((p) => p.external_reference === ref) });
    }
    return json({}, 404);
  };
  return { fetchImpl, preferencias, pagos };
}

function setup({ email = true } = {}) {
  const mp = fakeMercadoPago();
  const mailer = email ? fakeMailer() : { enabled: false, send: async () => {} };
  const config = testConfig(ENV);
  const { app } = makeApp(ENV, { mercadopago: createMercadoPagoService(config, { fetchImpl: mp.fetchImpl }), mailer });
  return { app, config, mp, mailer };
}

let paymentSeq = 5000;
/** Mercado Pago aprueba el pago (o cambia su estado) y quien pagó vuelve al sitio. */
async function mercadoPago(ctx, agent, pagoId, { status = 'approved' } = {}) {
  const pago = await Pago.findById(pagoId);
  paymentSeq += 1;
  const id = String(paymentSeq);
  ctx.mp.pagos.set(id, {
    id: Number(id),
    status,
    external_reference: pagoId,
    transaction_amount: pago.monto,
    currency_id: pago.moneda,
    payment_method_id: 'visa',
  });
  return agent.post('/api/pagos/confirmar').send({ pago_id: pagoId, payment_id: id });
}

/** Notificación firmada de Mercado Pago (así llegan los reembolsos). */
async function webhook(ctx, paymentId) {
  const ts = String(Date.now());
  const v1 = crypto.createHmac('sha256', ENV.MP_WEBHOOK_SECRET).update(`id:${paymentId};request-id:req-1;ts:${ts};`).digest('hex');
  return request(ctx.app)
    .post(`/api/webhooks/mercadopago?data.id=${paymentId}&type=payment`)
    .set('x-request-id', 'req-1')
    .set('x-signature', `ts=${ts},v1=${v1}`)
    .send({ type: 'payment', data: { id: paymentId } });
}

const linkDe = (mail) => mail.text.match(/https?:\/\/\S+/)[0];
const tokenDe = (mail) => new URLSearchParams(new URL(linkDe(mail)).hash.slice(1)).get('token');
const escuela = (data = {}) => createUser({ rol: 'instructor', acceso: false, nombre: 'Escuela Rueda', ...data });

describe('roles: el instructor de antes pasa a editor (una sola vez)', () => {
  it('convierte a los instructores que había y después respeta a los instructores nuevos', async () => {
    const viejo = await createUser({ rol: 'instructor', acceso: false });
    await runMigrations({});
    expect((await User.findById(viejo._id)).rol).toBe('editor');

    const nuevo = await escuela();
    await runMigrations({});
    expect((await User.findById(nuevo._id)).rol).toBe('instructor');
    expect(await mongoose.connection.collection('migraciones').countDocuments({ _id: 'rol-editor' })).toBe(1);
  });
});

describe('área del instructor', () => {
  it('es solo para instructores con la cuenta activa', async () => {
    const { app, config } = setup();
    for (const rol of ['alumno', 'editor', 'admin']) {
      expect((await agentAs(app, config, await createUser({ rol })).get('/api/instructor')).status).toBe(403);
    }
    expect((await request(app).get('/api/instructor')).status).toBe(401);
    const inactiva = await escuela({ activo: false });
    expect((await agentAs(app, config, inactiva).get('/api/instructor')).body.error.code).toBe('usuario_inactivo');
    expect((await agentAs(app, config, await escuela()).get('/api/instructor')).status).toBe(200);
  });

  it('compra un paquete de cupos: al aprobarse el pago quedan disponibles', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const agent = agentAs(ctx.app, ctx.config, await escuela());

    const compra = await agent.post('/api/instructor/cupos').send({ curso: curso.slug, cantidad: 5 });
    expect(compra.status).toBe(201);
    expect(compra.body.url).toMatch(/^https:\/\/mp\.example/);
    const pref = ctx.mp.preferencias[0];
    expect(pref.items[0]).toMatchObject({
      quantity: 5,
      unit_price: 2490,
      currency_id: 'UYU',
      title: 'Curso de prueba · 5 accesos de 90 días',
    });
    expect(pref.back_urls.success).toBe(`https://nexovial.example/app/pago?pago=${compra.body.pago_id}`);
    const pago = await Pago.findById(compra.body.pago_id);
    expect(pago).toMatchObject({ tipo: 'cupos', cantidad: 5, monto: 12450 });

    // Pendiente: todavía no hay cupos.
    await mercadoPago(ctx, agent, compra.body.pago_id, { status: 'in_process' });
    expect((await agent.get('/api/instructor')).body.pagos_en_curso).toHaveLength(1);
    expect(await Cupo.countDocuments({})).toBe(0);

    const conf = await mercadoPago(ctx, agent, compra.body.pago_id);
    expect(conf.body.pago).toMatchObject({ estado: 'aprobado', tipo: 'cupos', cantidad: 5 });
    expect(conf.body.cupos).toEqual({ disponibles: 5, asignados: 0, email_habilitado: true });
    // Confirmar otra vez (o que llegue el webhook) no duplica los cupos.
    await mercadoPago(ctx, agent, compra.body.pago_id);
    expect(await Cupo.countDocuments({ estado: 'disponible' })).toBe(5);

    const resumen = (await agent.get('/api/instructor')).body;
    expect(resumen.cursos.find((c) => c.id === curso.id)).toMatchObject({ cupos_disponibles: 5, cupos_asignados: 0, precio: 2490 });
    expect(resumen.pagos_en_curso).toHaveLength(0);

    expect((await agent.post('/api/instructor/cupos').send({ curso: curso.slug, cantidad: 0 })).status).toBe(400);
    expect((await agent.post('/api/instructor/cupos').send({ curso: curso.slug, cantidad: 201 })).status).toBe(400);
  });

  it('anota alumnos con sus cupos: crea las cuentas nuevas, invita por email y da los días de acceso', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    const agent = agentAs(ctx.app, ctx.config, instructor);
    await Cupo.insertMany([0, 1, 2].map(() => ({ instructor: instructor._id, curso: curso._id, dias_acceso: 90, origen: 'admin' })));
    const conCuenta = await createUser({ email: 'ya@example.com', nombre: 'Ya Tenía', acceso: false });

    const res = await agent.post('/api/instructor/inscripciones').send({
      curso: curso.slug,
      alumnos: [
        { nombre: 'Nueva Alumna', email: 'NUEVA@example.com ' },
        { nombre: 'Otro nombre', email: 'ya@example.com' },
        { nombre: 'Repetida', email: 'nueva@example.com' },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.pago).toBeNull();
    expect(res.body.pendientes).toEqual([]);
    expect(res.body.inscriptos.map((a) => [a.email, a.pendiente_activacion])).toEqual([
      ['nueva@example.com', true],
      ['ya@example.com', false],
    ]);

    // Cuenta nueva sin contraseña, pendiente de activación; la que ya existía conserva su nombre.
    const nueva = await User.findOne({ email: 'nueva@example.com' }).select('+password_hash');
    expect(nueva).toMatchObject({ nombre: 'Nueva Alumna', rol: 'alumno', pendiente_activacion: true });
    expect(nueva.password_hash).toBeUndefined();
    expect((await User.findById(conCuenta._id)).nombre).toBe('Ya Tenía');

    // Acceso de 90 días para los dos, y un cupo menos.
    for (const u of [nueva, conCuenta]) {
      const acceso = await Acceso.findOne({ usuario: u._id, curso: curso._id });
      expect(Math.round((acceso.fecha_expiracion - Date.now()) / DAY_MS)).toBe(90);
      expect(acceso.origen).toBe('instructor');
    }
    expect(await Cupo.countDocuments({ estado: 'disponible' })).toBe(1);
    expect(await Vinculo.countDocuments({ instructor: instructor._id })).toBe(2);

    // Emails: invitación a la cuenta nueva (enlace a /activar) y aviso a la que ya existía.
    await expect.poll(() => ctx.mailer.enviados.length).toBe(2);
    const invitacion = ctx.mailer.enviados.find((m) => m.to === 'nueva@example.com');
    expect(invitacion.subject).toBe('Escuela Rueda te anotó en Nexo Vial');
    expect(invitacion.text).toContain('«Curso de prueba»');
    expect(invitacion.text).toContain('vence en 7 días');
    expect(linkDe(invitacion)).toMatch(/^https:\/\/nexovial\.example\/activar#token=[A-Za-z0-9_-]{43}$/);
    const aviso = ctx.mailer.enviados.find((m) => m.to === 'ya@example.com');
    expect(aviso.subject).toBe('Tenés acceso a «Curso de prueba»');
    expect(linkDe(aviso)).toBe(`https://nexovial.example/app/cursos/${curso.slug}`);

    // El resumen muestra a los alumnos con su estado.
    const resumen = (await agent.get('/api/instructor')).body;
    expect(resumen.cursos[0]).toMatchObject({ cupos_disponibles: 1, cupos_asignados: 2 });
    expect(resumen.alumnos).toHaveLength(2);
    const fila = resumen.alumnos.find((a) => a.email === 'nueva@example.com');
    expect(fila).toMatchObject({ pendiente_activacion: true, cursos: [{ titulo: 'Curso de prueba', aprobados: 0 }] });
    expect(fila.cursos[0].acceso).toMatchObject({ tiene_acceso: true, motivo: 'acceso_activo' });
  });

  it('si no alcanzan los cupos, los que faltan se pagan y se anotan cuando se aprueba el pago', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    const agent = agentAs(ctx.app, ctx.config, instructor);
    await Cupo.create({ instructor: instructor._id, curso: curso._id, dias_acceso: 90, origen: 'admin' });

    const res = await agent.post('/api/instructor/inscripciones').send({
      curso: curso.slug,
      alumnos: [
        { nombre: 'Uno', email: 'uno@example.com' },
        { nombre: 'Dos', email: 'dos@example.com' },
        { nombre: 'Tres', email: 'tres@example.com' },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.inscriptos.map((a) => a.email)).toEqual(['uno@example.com']);
    expect(res.body.pendientes.map((a) => a.email)).toEqual(['dos@example.com', 'tres@example.com']);
    expect(res.body.pago.url).toMatch(/^https:\/\/mp\.example/);
    expect(ctx.mp.preferencias[0].items[0]).toMatchObject({ quantity: 2, unit_price: 2490 });
    // Hasta que se pague, «dos» y «tres» no tienen cuenta.
    expect(await User.exists({ email: 'dos@example.com' })).toBeNull();

    const conf = await mercadoPago(ctx, agent, res.body.pago.pago_id);
    expect(conf.body.pago).toMatchObject({ estado: 'aprobado', cantidad: 2, alumnos: [{ nombre: 'Dos' }, { nombre: 'Tres' }] });
    expect(conf.body.cupos).toEqual({ disponibles: 0, asignados: 3, email_habilitado: true });
    for (const email of ['dos@example.com', 'tres@example.com']) {
      const u = await User.findOne({ email });
      expect(u.pendiente_activacion).toBe(true);
      expect(await Acceso.exists({ usuario: u._id, curso: curso._id })).toBeTruthy();
    }
    await expect.poll(() => ctx.mailer.enviados.length).toBe(3);
    expect((await agent.get('/api/instructor')).body.alumnos).toHaveLength(3);
    // Ya aprobado: no se puede «reintentar».
    expect((await agent.post(`/api/instructor/pagos/${res.body.pago.pago_id}/reintentar`)).body.error.code).toBe('pago_en_curso');
  });

  it('un pago rechazado se reintenta con los mismos alumnos', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const agent = agentAs(ctx.app, ctx.config, await escuela());
    const res = await agent
      .post('/api/instructor/inscripciones')
      .send({ curso: curso.slug, alumnos: [{ nombre: 'Uno', email: 'uno@example.com' }] });
    await mercadoPago(ctx, agent, res.body.pago.pago_id, { status: 'rejected' });
    const otro = await agent.post(`/api/instructor/pagos/${res.body.pago.pago_id}/reintentar`);
    expect(otro.status).toBe(201);
    expect(await Pago.findById(otro.body.pago_id)).toMatchObject({ cantidad: 1, alumnos: [{ nombre: 'Uno', email: 'uno@example.com' }] });
    const ajeno = agentAs(ctx.app, ctx.config, await escuela());
    expect((await ajeno.post(`/api/instructor/pagos/${res.body.pago.pago_id}/reintentar`)).status).toBe(404);
  });

  it('en un curso gratis anota sin cupos ni pago; un curso sin precio no se puede usar', async () => {
    const ctx = setup();
    const gratis = await createCurso({ gratis: true, precio: 0 });
    const sinPrecio = await createCurso({ precio: 0 });
    const agent = agentAs(ctx.app, ctx.config, await escuela());
    const res = await agent
      .post('/api/instructor/inscripciones')
      .send({ curso: gratis.slug, alumnos: [{ nombre: 'Ana', email: 'ana@example.com' }] });
    expect(res.body).toMatchObject({ pago: null, pendientes: [], inscriptos: [{ email: 'ana@example.com' }] });
    expect(await Cupo.countDocuments({})).toBe(0);
    const otro = await agent
      .post('/api/instructor/inscripciones')
      .send({ curso: sinPrecio.slug, alumnos: [{ nombre: 'Ana', email: 'ana@example.com' }] });
    expect(otro.body.error.code).toBe('precio_no_definido');
  });

  it('valida los alumnos antes de anotar a nadie', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const agent = agentAs(ctx.app, ctx.config, await escuela());
    const mal = await agent.post('/api/instructor/inscripciones').send({
      curso: curso.slug,
      alumnos: [
        { nombre: 'Bien', email: 'bien@example.com' },
        { nombre: 'X', email: 'no-es-un-email' },
      ],
    });
    expect(mal.status).toBe(400);
    expect(await User.exists({ email: 'bien@example.com' })).toBeNull();
    expect((await agent.post('/api/instructor/inscripciones').send({ curso: curso.slug, alumnos: [] })).status).toBe(400);
  });
});

describe('invitación y activación de la cuenta', () => {
  async function anotar(ctx, { email = 'nueva@example.com' } = {}) {
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    const agent = agentAs(ctx.app, ctx.config, instructor);
    await Cupo.create({ instructor: instructor._id, curso: curso._id, dias_acceso: 90, origen: 'admin' });
    const res = await agent.post('/api/instructor/inscripciones').send({ curso: curso.slug, alumnos: [{ nombre: 'Nueva Alumna', email }] });
    return { agent, instructor, curso, alumnoId: res.body.inscriptos[0].id };
  }

  it('la persona activa su cuenta con el enlace: acepta la política, elige su contraseña y queda adentro', async () => {
    const ctx = setup();
    await anotar(ctx);
    await expect.poll(() => ctx.mailer.enviados.length).toBe(1);
    const token = tokenDe(ctx.mailer.enviados[0]);

    // Antes de activarla: no puede ingresar ni registrarse con ese email.
    const login = await request(ctx.app).post('/api/auth/login').send({ email: 'nueva@example.com', password: 'cualquiera1' });
    expect(login.body.error.code).toBe('cuenta_sin_activar');
    const registro = await request(ctx.app)
      .post('/api/auth/register')
      .send({ nombre: 'Intrusa', email: 'nueva@example.com', password: 'otra-clave-1', acepta_privacidad: true });
    expect(registro.body.error.code).toBe('cuenta_invitada');

    const v = await request(ctx.app).post('/api/auth/restablecer/verificar').send({ token });
    expect(v.body).toEqual({
      valido: true,
      email: 'nueva@example.com',
      nombre: 'Nueva Alumna',
      activacion: true,
      requiere_privacidad: true,
      instructor: 'Escuela Rueda',
    });

    const sinAceptar = await request(ctx.app).post('/api/auth/restablecer').send({ token, password: 'clave-nueva-2026' });
    expect(sinAceptar.status).toBe(400);
    expect(sinAceptar.body.error.campos).toHaveProperty('acepta_privacidad');

    const agent = request.agent(ctx.app);
    const ok = await agent
      .post('/api/auth/restablecer')
      .send({ token, password: 'clave-nueva-2026', nombre: 'Nueva Alumna Pérez', acepta_privacidad: true });
    expect(ok.status).toBe(200);
    expect(getCookie(ok, 'nexovial_sesion')).toBeTruthy();
    const u = await User.findOne({ email: 'nueva@example.com' });
    expect(u).toMatchObject({ nombre: 'Nueva Alumna Pérez', pendiente_activacion: false, proveedores: ['local'] });
    expect(u.privacidad.aceptada_en).toBeInstanceOf(Date);
    expect((await agent.get('/api/cursos/mios')).body.cursos[0].acceso.tiene_acceso).toBe(true);
    expect((await request(ctx.app).post('/api/auth/login').send({ email: 'nueva@example.com', password: 'clave-nueva-2026' })).status).toBe(
      200,
    );
  });

  it('«¿Olvidaste tu contraseña?» con una cuenta sin activar manda el enlace para activarla', async () => {
    const ctx = setup();
    await anotar(ctx);
    await expect.poll(() => ctx.mailer.enviados.length).toBe(1);
    await request(ctx.app).post('/api/auth/olvide').send({ email: 'nueva@example.com' });
    // Un pedido por minuto como máximo: la invitación recién enviada cuenta, así que se simula el paso del tiempo.
    await User.updateOne({ email: 'nueva@example.com' }, { $set: { 'reset.pedido_en': new Date(Date.now() - 120_000) } });
    await request(ctx.app).post('/api/auth/olvide').send({ email: 'nueva@example.com' });
    await expect.poll(() => ctx.mailer.enviados.length).toBe(2);
    expect(ctx.mailer.enviados[1].subject).toBe('Activá tu cuenta de Nexo Vial');
    expect(linkDe(ctx.mailer.enviados[1])).toMatch(/\/activar#token=/);
  });

  it('el instructor reenvía la invitación o copia el enlace mientras la cuenta no se activó', async () => {
    const ctx = setup();
    const { agent, alumnoId } = await anotar(ctx);
    await expect.poll(() => ctx.mailer.enviados.length).toBe(1);

    const enlace = await agent.post(`/api/instructor/alumnos/${alumnoId}/invitacion`).send({});
    expect(enlace.body.url).toMatch(/^https:\/\/nexovial\.example\/activar#token=[A-Za-z0-9_-]{43}$/);
    // El enlace del email anterior deja de servir.
    const viejo = tokenDe(ctx.mailer.enviados[0]);
    expect((await request(ctx.app).post('/api/auth/restablecer/verificar').send({ token: viejo })).body.valido).toBe(false);

    const reenvio = await agent.post(`/api/instructor/alumnos/${alumnoId}/invitacion`).send({ enviar: true });
    expect(reenvio.body).toMatchObject({ enviado: true, email: 'nueva@example.com' });
    expect(ctx.mailer.enviados).toHaveLength(2);

    // Ya activada: no hay enlaces que el instructor pueda usar.
    const token = tokenDe(ctx.mailer.enviados[1]);
    await request(ctx.app).post('/api/auth/restablecer').send({ token, password: 'clave-nueva-2026', acepta_privacidad: true });
    const activa = await agent.post(`/api/instructor/alumnos/${alumnoId}/invitacion`).send({});
    expect(activa.status).toBe(409);
    expect(activa.body.error.code).toBe('cuenta_activa');
  });

  it('corrige el email de una invitación mal escrita y la manda a la dirección nueva', async () => {
    const ctx = setup();
    const { agent, alumnoId } = await anotar(ctx, { email: 'nueva@exmaple.com' });
    await expect.poll(() => ctx.mailer.enviados.length).toBe(1);
    const viejo = tokenDe(ctx.mailer.enviados[0]);
    await createUser({ email: 'ocupado@example.com' });

    expect((await agent.patch(`/api/instructor/alumnos/${alumnoId}`).send({ email: 'ocupado@example.com' })).body.error.code).toBe(
      'email_en_uso',
    );
    const ok = await agent.patch(`/api/instructor/alumnos/${alumnoId}`).send({ email: 'nueva@example.com' });
    expect(ok.body).toMatchObject({ alumno: { email: 'nueva@example.com' }, email_enviado: true });
    await expect.poll(() => ctx.mailer.enviados.length).toBe(2);
    expect(ctx.mailer.enviados[1].to).toBe('nueva@example.com');
    expect((await request(ctx.app).post('/api/auth/restablecer/verificar').send({ token: viejo })).body.valido).toBe(false);
  });

  it('sin email configurado, el instructor copia el enlace y se lo manda él', async () => {
    const ctx = setup({ email: false });
    const { agent, alumnoId } = await anotar(ctx);
    expect((await agent.get('/api/instructor')).body.email_habilitado).toBe(false);
    expect((await agent.post(`/api/instructor/alumnos/${alumnoId}/invitacion`).send({ enviar: true })).body.error.code).toBe(
      'email_no_configurado',
    );
    expect((await agent.post(`/api/instructor/alumnos/${alumnoId}/invitacion`).send({})).body.url).toMatch(/\/activar#token=/);
  });
});

describe('lo que ve cada instructor', () => {
  it('solo sus alumnos, y de cada uno solo los cursos en los que lo anotó', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const otroCurso = await createCurso();
    const m1 = await createModulo({ curso, orden: 1 });
    await createModulo({ curso, orden: 2 });
    const a = await escuela({ nombre: 'Escuela A' });
    const b = await escuela({ nombre: 'Escuela B' });
    await Cupo.create({ instructor: a._id, curso: curso._id, dias_acceso: 90, origen: 'admin' });
    const agentA = agentAs(ctx.app, ctx.config, a);
    const res = await agentA
      .post('/api/instructor/inscripciones')
      .send({ curso: curso.slug, alumnos: [{ nombre: 'Luz', email: 'luz@example.com' }] });
    const luz = await User.findById(res.body.inscriptos[0].id);
    // Luz además compró otro curso por su cuenta y aprobó el primer módulo.
    await darAcceso(luz, { curso: otroCurso });
    await Progreso.create({ usuario: luz._id, modulo: m1._id, aprobado_en: new Date(), video: { visto_en: new Date() } });

    const detalle = await agentA.get(`/api/instructor/alumnos/${luz.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body.cursos.map((c) => c.curso.titulo)).toEqual(['Curso de prueba']);
    expect(detalle.body.cursos[0].resumen).toMatchObject({ aprobados: 1, total: 2 });
    expect(detalle.body.cursos[0].modulos.map((m) => m.estado)).toEqual(['aprobado', 'disponible']);
    expect((await agentA.get('/api/instructor')).body.alumnos[0].cursos).toHaveLength(1);

    const agentB = agentAs(ctx.app, ctx.config, b);
    expect((await agentB.get(`/api/instructor/alumnos/${luz.id}`)).status).toBe(404);
    expect((await agentB.get('/api/instructor')).body.alumnos).toEqual([]);
    expect((await agentB.post(`/api/instructor/alumnos/${luz.id}/invitacion`).send({})).status).toBe(404);
  });
});

describe('reembolsos y administración de cupos', () => {
  it('si se reembolsa un pago de cupos, se anulan y a los alumnos se les descuentan esos días', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    const agent = agentAs(ctx.app, ctx.config, instructor);
    const res = await agent.post('/api/instructor/inscripciones').send({
      curso: curso.slug,
      alumnos: [{ nombre: 'Uno', email: 'uno@example.com' }],
    });
    await mercadoPago(ctx, agent, res.body.pago.pago_id);
    const uno = await User.findOne({ email: 'uno@example.com' });
    expect(await Acceso.exists({ usuario: uno._id, curso: curso._id, fecha_expiracion: { $gt: new Date() } })).toBeTruthy();
    // Además compra 2 cupos sueltos, que se reembolsan sin haberlos usado.
    const sueltos = await agent.post('/api/instructor/cupos').send({ curso: curso.slug, cantidad: 2 });
    await mercadoPago(ctx, agent, sueltos.body.pago_id);
    expect(await Cupo.countDocuments({ estado: 'disponible' })).toBe(2);

    for (const pagoId of [res.body.pago.pago_id, sueltos.body.pago_id]) {
      const pago = await Pago.findById(pagoId);
      ctx.mp.pagos.set(pago.payment_id, { ...ctx.mp.pagos.get(pago.payment_id), status: 'refunded' });
      expect((await webhook(ctx, pago.payment_id)).status).toBe(200);
      await expect.poll(async () => (await Pago.findById(pagoId)).estado).toBe('reembolsado');
    }
    await expect.poll(() => Cupo.countDocuments({ estado: 'anulado' })).toBe(3);
    const acceso = await Acceso.findOne({ usuario: uno._id, curso: curso._id });
    expect(acceso.fecha_expiracion.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect((await agent.get('/api/instructor')).body.cursos[0]).toMatchObject({ cupos_disponibles: 0, cupos_asignados: 0 });
  });

  it('un admin agrega cupos (por ejemplo, pagados por transferencia) o quita los que no se usaron', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    const admin = agentAs(ctx.app, ctx.config, await createUser({ rol: 'admin', acceso: false }));
    const editor = agentAs(ctx.app, ctx.config, await createUser({ rol: 'editor', acceso: false }));

    expect(
      (await editor.post(`/api/panel/usuarios/${instructor.id}/cupos`).send({ curso: curso.id, accion: 'agregar', cantidad: 3 })).status,
    ).toBe(403);
    const alumno = await createUser();
    expect(
      (await admin.post(`/api/panel/usuarios/${alumno.id}/cupos`).send({ curso: curso.id, accion: 'agregar', cantidad: 3 })).body.error
        .code,
    ).toBe('no_es_instructor');

    const agregados = await admin
      .post(`/api/panel/usuarios/${instructor.id}/cupos`)
      .send({ curso: curso.id, accion: 'agregar', cantidad: 3 });
    expect(agregados.body).toEqual({ cupos: { disponibles: 3, asignados: 0 }, cambiados: 3 });
    const quitados = await admin
      .post(`/api/panel/usuarios/${instructor.id}/cupos`)
      .send({ curso: curso.id, accion: 'quitar', cantidad: 5 });
    expect(quitados.body).toEqual({ cupos: { disponibles: 0, asignados: 0 }, cambiados: 3 });

    // La ficha del instructor muestra sus cupos; la de un alumno, quién lo anotó.
    await admin.post(`/api/panel/usuarios/${instructor.id}/cupos`).send({ curso: curso.id, accion: 'agregar', cantidad: 2 });
    await agentAs(ctx.app, ctx.config, instructor)
      .post('/api/instructor/inscripciones')
      .send({ curso: curso.slug, alumnos: [{ nombre: 'Luz', email: 'luz@example.com' }] });
    const ficha = await admin.get(`/api/panel/alumnos/${instructor.id}`);
    expect(ficha.body.instructor).toMatchObject({
      alumnos: 1,
      cupos: [{ curso: { titulo: 'Curso de prueba' }, disponibles: 1, asignados: 1 }],
    });
    const luz = await User.findOne({ email: 'luz@example.com' });
    const fichaLuz = await admin.get(`/api/panel/alumnos/${luz.id}`);
    expect(fichaLuz.body.anotado_por).toEqual([{ id: instructor.id, nombre: 'Escuela Rueda', cursos: ['Curso de prueba'] }]);
    expect(fichaLuz.body.instructor).toBeNull();
  });

  it('al eliminar su cuenta, el alumno deja de figurar entre los del instructor', async () => {
    const ctx = setup();
    const curso = await cursoDePrueba();
    const instructor = await escuela();
    await Cupo.create({ instructor: instructor._id, curso: curso._id, dias_acceso: 90, origen: 'admin' });
    const agent = agentAs(ctx.app, ctx.config, instructor);
    const luz = await createUser({ email: 'luz@example.com', acceso: false });
    await agent.post('/api/instructor/inscripciones').send({ curso: curso.slug, alumnos: [{ nombre: 'Luz', email: 'luz@example.com' }] });

    const exportado = await agentAs(ctx.app, ctx.config, luz).get('/api/account/export');
    expect(exportado.body.instructores).toEqual([{ nombre: 'Escuela Rueda', email: instructor.email, cursos: ['Curso de prueba'] }]);

    await agentAs(ctx.app, ctx.config, luz).delete('/api/account').send({ confirmacion: 'ELIMINAR' });
    expect((await agent.get('/api/instructor')).body.alumnos).toEqual([]);
    expect(await Cupo.findOne({ estado: 'asignado' })).toMatchObject({ alumno: null });
  });
});
