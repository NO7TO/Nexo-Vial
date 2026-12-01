// Mercado Pago (Checkout Pro): preferencias de pago, consulta de pagos y firma de los webhooks.
// Documentación: https://www.mercadopago.com.uy/developers/es/docs/checkout-pro
import crypto from 'node:crypto';
import { HttpError } from '../utils/httpError.js';

const API = 'https://api.mercadopago.com';

/**
 * Valida la cabecera x-signature de una notificación ("ts=...,v1=...").
 * Manifest: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (se omiten las partes que no vienen),
 * firmado con HMAC-SHA256 y la clave secreta del webhook.
 */
export function verifyMercadoPagoSignature({ secret, xSignature, xRequestId, dataId }) {
  if (!secret) return { verificada: null, motivo: 'sin_secreto' };
  if (typeof xSignature !== 'string' || !xSignature) return { verificada: false, motivo: 'sin_firma' };

  const partes = Object.fromEntries(
    xSignature.split(',').map((p) => {
      const [k, ...v] = p.split('=');
      return [k.trim(), v.join('=').trim()];
    }),
  );
  const { ts, v1 } = partes;
  if (!ts || !v1) return { verificada: false, motivo: 'firma_incompleta' };

  let manifest = '';
  if (dataId) manifest += `id:${String(dataId).toLowerCase()};`;
  if (xRequestId) manifest += `request-id:${xRequestId};`;
  manifest += `ts:${ts};`;

  const esperado = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(esperado, 'utf8');
  const b = Buffer.from(v1.toLowerCase(), 'utf8');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { verificada: ok, motivo: ok ? 'ok' : 'firma_invalida', ts: Number(ts) };
}

/** Estado de un pago de Mercado Pago → estado de nuestro registro de pago. */
export function mapPaymentStatus(status) {
  switch (status) {
    case 'approved':
      return 'aprobado';
    case 'rejected':
      return 'rechazado';
    case 'cancelled':
      return 'cancelado';
    case 'refunded':
    case 'charged_back':
      return 'reembolsado';
    case 'pending':
    case 'in_process':
    case 'authorized':
    case 'in_mediation':
      return 'en_proceso';
    default:
      return 'pendiente';
  }
}

export function createMercadoPagoService(config, { fetchImpl = globalThis.fetch } = {}) {
  const mp = config.mercadopago;

  async function api(path, { method = 'GET', body, idempotencyKey } = {}) {
    if (!mp.enabled) {
      throw new HttpError(503, 'Los pagos todavía no están habilitados. Escribinos y te ayudamos.', { code: 'pagos_no_disponibles' });
    }
    let res;
    try {
      res = await fetchImpl(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${mp.accessToken}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new HttpError(502, 'No pudimos comunicarnos con Mercado Pago. Probá de nuevo en un rato.', {
        code: 'mercadopago_sin_conexion',
      });
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new HttpError(
        res.status === 404 ? 404 : 502,
        res.status === 404 ? 'Mercado Pago no encontró ese pago.' : 'Mercado Pago respondió con un error.',
        {
          code: res.status === 404 ? 'pago_no_encontrado' : 'mercadopago_error',
          details: { status: res.status, mensaje: data?.message ?? null },
        },
      );
    }
    return data;
  }

  return {
    get enabled() {
      return mp.enabled;
    },
    get testMode() {
      return mp.testMode;
    },
    createPreference(body, idempotencyKey) {
      return api('/checkout/preferences', { method: 'POST', body, idempotencyKey });
    },
    getPayment(id) {
      return api(`/v1/payments/${encodeURIComponent(id)}`);
    },
    searchPaymentsByReference(externalReference) {
      const params = new URLSearchParams({ external_reference: externalReference, sort: 'date_created', criteria: 'desc' });
      return api(`/v1/payments/search?${params}`);
    },
    verifySignature({ xSignature, xRequestId, dataId }) {
      return verifyMercadoPagoSignature({ secret: mp.webhookSecret, xSignature, xRequestId, dataId });
    },
  };
}
