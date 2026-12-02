import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Acceso, Pago } from '../src/models/index.js';
import { createMercadoPagoService } from '../src/services/mercadopago.service.js';
import { DAY_MS } from '../src/utils/dates.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  testConfig,
  createUser,
  createCurso,
  cursoDePrueba,
  agentAs,
  SLUG_PRUEBA,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const ENV = {
  MP_ACCESS_TOKEN: 'APP_USR-token-de-prueba',
  MP_WEBHOOK_SECRET: 'secreto-webhook',
  FRONTEND_URL: 'https://nexovial.example',
};

/** Simula la API de Mercado Pago: guarda las preferencias creadas y responde los pagos cargados. */
function fakeMercadoPago() {
  const preferencias = [];
  const pagos = new Map();
  const fetchImpl = async (url, opts = {}) => {
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    expect(opts.headers.Authorization).toBe(`Bearer ${ENV.MP_ACCESS_TOKEN}`);
    if (url.endsWith('/checkout/preferences')) {
      const body = JSON.parse(opts.body);
      preferencias.push({ body, idempotency: opts.headers['X-Idempotency-Key'] });
      return json({
        id: `pref-${preferencias.length}`,
        init_point: `https://www.mercadopago.com.uy/checkout/v1/redirect?pref_id=pref-${preferencias.length}`,
      });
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

function setup() {
  const fake = fakeMercadoPago();
  const config = testConfig(ENV);
  const { app } = makeApp(ENV, { mercadopago: createMercadoPagoService(config, { fetchImpl: fake.fetchImpl }) });
  return { app, config, fake };
}

const aprobado = (pagoId, data = {}) => ({
  id: 1001,
  status: 'approved',
  status_detail: 'accredited',
  external_reference: pagoId,
  transaction_amount: 2490,
  currency_id: 'UYU',
  payment_method_id: 'visa',
  ...data,
});

/** Inicia la compra de un curso (por defecto el de prueba: 2490 UYU, 90 días). */
async function iniciarCompra({ app, config }, user, curso = null) {
  const slug = (curso ?? (await cursoDePrueba())).slug;
  const agent = agentAs(app, config, user);
  const res = await agent.post('/api/pagos/checkout').send({ curso: slug });
  return { agent, res };
}

const accesoDe = async (user, curso = null) => Acceso.findOne({ usuario: user._id, curso: (curso ?? (await cursoDePrueba()))._id }).lean();

describe('checkout con Mercado Pago', () => {
  it('crea el pago y la preferencia, y devuelve el enlace de pago', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false, nombre: 'Lucía' });
    const { res } = await iniciarCompra(ctx, user);
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^https:\/\/www\.mercadopago\.com\.uy\/checkout/);

    const pago = await Pago.findById(res.body.pago_id).lean();
    expect(pago).toMatchObject({
      estado: 'pendiente',
      concepto: 'Curso de prueba · 90 días de acceso',
      monto: 2490,
      moneda: 'UYU',
      dias_acceso: 90,
      preference_id: 'pref-1',
      email: user.email,
    });
    expect(String(pago.curso)).toBe((await cursoDePrueba()).id);

    const { body, idempotency } = ctx.fake.preferencias[0];
    expect(idempotency).toBe(`checkout-${pago._id}`);
    expect(body).toMatchObject({
      external_reference: String(pago._id),
      items: [{ id: `curso-${SLUG_PRUEBA}`, quantity: 1, unit_price: 2490, currency_id: 'UYU' }],
      payer: { email: user.email },
      auto_return: 'approved',
      notification_url: 'https://nexovial.example/api/webhooks/mercadopago',
      back_urls: { success: `https://nexovial.example/app/pago?pago=${pago._id}` },
    });
  });

  it('cada curso se compra con su propio precio y sus días', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const otro = await createCurso({ titulo: 'Manejo defensivo', precio: 1500, moneda: 'USD', dias_acceso: 30 });
    const { res } = await iniciarCompra(ctx, user, otro);
    expect(res.status).toBe(201);
    expect(await Pago.findById(res.body.pago_id).lean()).toMatchObject({ monto: 1500, moneda: 'USD', dias_acceso: 30 });
    expect(ctx.fake.preferencias[0].body.items[0]).toMatchObject({ unit_price: 1500, currency_id: 'USD' });
  });

  it('sin precio definido, gratis, en borrador o sin Mercado Pago configurado no se puede comprar', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const agent = agentAs(ctx.app, ctx.config, user);
    const comprar = (curso) => agent.post('/api/pagos/checkout').send({ curso });

    // Precio 0 sin marcar «gratis» = precio sin definir.
    const sinPrecio = await createCurso({ precio: 0 });
    expect((await comprar(sinPrecio.slug)).body.error.code).toBe('precio_no_definido');
    const gratis = await createCurso({ gratis: true, precio: 0 });
    expect((await comprar(gratis.slug)).body.error.code).toBe('curso_gratis');
    const borrador = await createCurso({ publicado: false });
    expect((await comprar(borrador.slug)).status).toBe(404);
    expect((await comprar('no-existe')).body.error.code).toBe('curso_no_encontrado');
    expect((await agent.post('/api/pagos/checkout').send({})).status).toBe(400);
    expect(await Pago.countDocuments()).toBe(0);

    const { app, config } = makeApp();
    const curso = await cursoDePrueba();
    const sinMp = await agentAs(app, config, user).post('/api/pagos/checkout').send({ curso: curso.slug });
    expect(sinMp.status).toBe(503);
    expect(sinMp.body.error.code).toBe('pagos_no_disponibles');
  });

  it('requiere sesión', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/pagos/checkout').send({ curso: SLUG_PRUEBA })).status).toBe(401);
  });
});

describe('confirmación del pago', () => {
  it('al volver de Mercado Pago se confirma y se habilita el acceso a ese curso; es idempotente', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const otro = await createCurso();
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));

    const conf = await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    expect(conf.status).toBe(200);
    expect(conf.body.pago).toMatchObject({ estado: 'aprobado', metodo: 'visa', payment_id: '1001', curso: { slug: SLUG_PRUEBA } });
    expect(conf.body.curso).toMatchObject({ slug: SLUG_PRUEBA, titulo: 'Curso de prueba' });
    expect(conf.body.acceso).toMatchObject({ tiene_acceso: true, dias_restantes: 90 });
    expect(await accesoDe(user)).toMatchObject({ origen: 'pago' });
    // Los demás cursos siguen sin comprar.
    expect(await accesoDe(user, otro)).toBeNull();

    const hasta = (await accesoDe(user)).fecha_expiracion.getTime();
    // Repetir la confirmación (o que llegue el webhook) no vuelve a sumar días.
    await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    expect((await accesoDe(user)).fecha_expiracion.getTime()).toBe(hasta);
  });

  it('sin payment_id busca el pago por la referencia; si todavía no existe queda pendiente', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent, res } = await iniciarCompra(ctx, user);
    const pendiente = await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id });
    expect(pendiente.body.pago.estado).toBe('pendiente');
    expect(pendiente.body.acceso.tiene_acceso).toBe(false);

    ctx.fake.pagos.set('1002', aprobado(res.body.pago_id, { id: 1002 }));
    const ok = await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id });
    expect(ok.body.pago.estado).toBe('aprobado');
  });

  it('una renovación suma los días al vencimiento vigente de ese curso', async () => {
    const ctx = setup();
    const user = await createUser({ dias: 10 });
    const vence = (await accesoDe(user)).fecha_expiracion;
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));
    await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    const nuevo = (await accesoDe(user)).fecha_expiracion.getTime();
    expect(Math.abs(nuevo - (vence.getTime() + 90 * DAY_MS))).toBeLessThan(1000);
    expect(await Acceso.countDocuments({ usuario: user._id })).toBe(1);
  });

  it('no habilita el acceso si el monto o la moneda no coinciden', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id, { transaction_amount: 10 }));
    const conf = await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    expect(conf.body.acceso.tiene_acceso).toBe(false);
  });

  it('no se puede confirmar con un pago de otra compra ni la compra de otra persona', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('2000', aprobado('aaaaaaaaaaaaaaaaaaaaaaaa', { id: 2000 }));
    expect((await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '2000' })).status).toBe(400);

    const otra = agentAs(ctx.app, ctx.config, await createUser({ acceso: false }));
    expect((await otra.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id })).status).toBe(404);
  });
});

describe('webhook de Mercado Pago', () => {
  const firmar = ({ dataId, requestId, ts = String(Date.now()) }) =>
    `ts=${ts},v1=${crypto.createHmac('sha256', ENV.MP_WEBHOOK_SECRET).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex')}`;

  it('con firma válida aplica el pago aprobado', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));

    const hook = await request(ctx.app)
      .post('/api/webhooks/mercadopago?data.id=1001&type=payment')
      .set('x-request-id', 'req-123')
      .set('x-signature', firmar({ dataId: '1001', requestId: 'req-123' }))
      .send({ action: 'payment.updated', type: 'payment', data: { id: '1001' } });
    expect(hook.status).toBe(200);
    await expect.poll(async () => (await Pago.findById(res.body.pago_id)).estado).toBe('aprobado');
    await expect.poll(async () => Boolean(await accesoDe(user))).toBe(true);
  });

  it('con firma inválida responde 401 y no consulta el pago', async () => {
    const ctx = setup();
    const res = await request(ctx.app)
      .post('/api/webhooks/mercadopago?data.id=1001&type=payment')
      .set('x-request-id', 'req-123')
      .set('x-signature', firmar({ dataId: '9999', requestId: 'req-123' }))
      .send({ type: 'payment', data: { id: '1001' } });
    expect(res.status).toBe(401);
  });

  it('un reembolso descuenta los días que había dado ese pago', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));
    await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    const tieneAcceso = async () => (await agent.get(`/api/cursos/${SLUG_PRUEBA}/estado`)).body.acceso.tiene_acceso;
    expect(await tieneAcceso()).toBe(true);

    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id, { status: 'refunded' }));
    await request(ctx.app)
      .post('/api/webhooks/mercadopago?data.id=1001&type=payment')
      .set('x-request-id', 'r2')
      .set('x-signature', firmar({ dataId: '1001', requestId: 'r2' }))
      .send({ type: 'payment', data: { id: '1001' } });
    await expect.poll(async () => (await Pago.findById(res.body.pago_id)).estado).toBe('reembolsado');
    await expect.poll(tieneAcceso).toBe(false);
  });

  it('mis pagos', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent } = await iniciarCompra(ctx, user);
    const mios = await agent.get('/api/pagos');
    expect(mios.body.pagos).toHaveLength(1);
    expect(mios.body.pagos[0]).toMatchObject({ estado: 'pendiente', monto: 2490, curso: { slug: SLUG_PRUEBA, titulo: 'Curso de prueba' } });
  });
});
