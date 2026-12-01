import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Pago, User } from '../src/models/index.js';
import { createMercadoPagoService } from '../src/services/mercadopago.service.js';
import { updateSettings } from '../src/services/settings.service.js';
import { addDays, DAY_MS } from '../src/utils/dates.js';
import { connectTestDb, disconnectTestDb, clearDb, makeApp, testConfig, createUser, agentAs } from './helpers.js';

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

async function iniciarCompra({ app, config }, user) {
  await updateSettings(config, { precio: 2490, moneda: 'UYU', dias_acceso: 90 });
  const agent = agentAs(app, config, user);
  const res = await agent.post('/api/pagos/checkout');
  return { agent, res };
}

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
      monto: 2490,
      moneda: 'UYU',
      dias_acceso: 90,
      preference_id: 'pref-1',
      email: user.email,
    });

    const { body, idempotency } = ctx.fake.preferencias[0];
    expect(idempotency).toBe(`checkout-${pago._id}`);
    expect(body).toMatchObject({
      external_reference: String(pago._id),
      items: [{ quantity: 1, unit_price: 2490, currency_id: 'UYU' }],
      payer: { email: user.email },
      auto_return: 'approved',
      notification_url: 'https://nexovial.example/api/webhooks/mercadopago',
      back_urls: { success: `https://nexovial.example/app/pago?pago=${pago._id}` },
    });
  });

  it('sin precio definido o sin Mercado Pago configurado no se puede comprar', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const sinPrecio = await agentAs(ctx.app, ctx.config, user).post('/api/pagos/checkout');
    expect(sinPrecio.body.error.code).toBe('precio_no_definido');

    const { app, config } = makeApp();
    await updateSettings(config, { precio: 100 });
    const sinMp = await agentAs(app, config, user).post('/api/pagos/checkout');
    expect(sinMp.status).toBe(503);
    expect(sinMp.body.error.code).toBe('pagos_no_disponibles');
  });

  it('requiere sesión', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/pagos/checkout')).status).toBe(401);
  });
});

describe('confirmación del pago', () => {
  it('al volver de Mercado Pago se confirma y se habilita el acceso; es idempotente', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));

    const conf = await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    expect(conf.status).toBe(200);
    expect(conf.body.pago).toMatchObject({ estado: 'aprobado', metodo: 'visa', payment_id: '1001' });
    expect(conf.body.acceso).toMatchObject({ tiene_acceso: true, dias_restantes: 90 });

    const hasta = (await User.findById(user._id)).fecha_expiracion.getTime();
    // Repetir la confirmación (o que llegue el webhook) no vuelve a sumar días.
    await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    expect((await User.findById(user._id)).fecha_expiracion.getTime()).toBe(hasta);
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

  it('una renovación suma los días al vencimiento vigente', async () => {
    const ctx = setup();
    const vence = addDays(new Date(), 10);
    const user = await createUser({ fecha_expiracion: vence });
    const { agent, res } = await iniciarCompra(ctx, user);
    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id));
    await agent.post('/api/pagos/confirmar').send({ pago_id: res.body.pago_id, payment_id: '1001' });
    const nuevo = (await User.findById(user._id)).fecha_expiracion.getTime();
    expect(Math.abs(nuevo - (vence.getTime() + 90 * DAY_MS))).toBeLessThan(1000);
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
    await expect.poll(async () => Boolean((await User.findById(user._id)).fecha_expiracion)).toBe(true);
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
    expect((await agent.get('/api/access')).body.tiene_acceso).toBe(true);

    ctx.fake.pagos.set('1001', aprobado(res.body.pago_id, { status: 'refunded' }));
    await request(ctx.app)
      .post('/api/webhooks/mercadopago?data.id=1001&type=payment')
      .set('x-request-id', 'r2')
      .set('x-signature', firmar({ dataId: '1001', requestId: 'r2' }))
      .send({ type: 'payment', data: { id: '1001' } });
    await expect.poll(async () => (await Pago.findById(res.body.pago_id)).estado).toBe('reembolsado');
    await expect.poll(async () => (await agent.get('/api/access')).body.tiene_acceso).toBe(false);
  });

  it('mis pagos', async () => {
    const ctx = setup();
    const user = await createUser({ acceso: false });
    const { agent } = await iniciarCompra(ctx, user);
    const mios = await agent.get('/api/pagos');
    expect(mios.body.pagos).toHaveLength(1);
    expect(mios.body.pagos[0]).toMatchObject({ estado: 'pendiente', monto: 2490 });
  });
});
