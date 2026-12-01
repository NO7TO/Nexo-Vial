import { Router } from 'express';
import { Modulo } from '../models/index.js';
import { bunnyStatusToEstado } from '../services/bunny.service.js';
import { videoListo } from '../models/Modulo.js';

/**
 * Notificaciones servidor a servidor. Se responde rápido (Mercado Pago espera la respuesta
 * en menos de 22 s) y siempre se vuelve a consultar el dato a la API del proveedor: el cuerpo
 * de la notificación solo se usa para saber qué consultar.
 */
export function createWebhooksRouter({ mercadopago, payments, bunny, logger }) {
  const router = Router();

  router.post('/mercadopago', async (req, res) => {
    // Webhooks: ?data.id=123&type=payment · IPN (formato anterior): ?topic=payment&id=123
    const tipo = req.query.type ?? req.query.topic ?? req.body?.type;
    const dataId = req.query['data.id'] ?? req.query.id ?? req.body?.data?.id;

    const firma = mercadopago.verifySignature({
      xSignature: req.get('x-signature'),
      xRequestId: req.get('x-request-id'),
      dataId: req.query['data.id'] ?? req.body?.data?.id,
    });
    if (firma.verificada === false) {
      logger.warn('Webhook de Mercado Pago con firma inválida', { motivo: firma.motivo });
      return res.status(401).json({ error: { code: 'firma_invalida', message: 'Firma inválida.' } });
    }

    res.status(200).json({ recibido: true });
    if (tipo !== 'payment' || !dataId) return;

    try {
      const payment = await mercadopago.getPayment(String(dataId));
      const pago = await payments.applyPayment(payment);
      logger.info('Webhook de Mercado Pago procesado', { payment_id: String(dataId), estado: pago?.estado ?? 'sin_registro' });
    } catch (err) {
      logger.error('No se pudo procesar el webhook de Mercado Pago', { err, payment_id: String(dataId) });
    }
  });

  // Bunny Stream avisa cuando un video terminó de codificarse (o falló).
  router.post('/bunny', async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    const firma = bunny.verifyWebhook(raw, req.get('x-bunnystream-signature'));
    if (firma === false) {
      logger.warn('Webhook de Bunny con firma inválida');
      return res.status(401).json({ error: { code: 'firma_invalida', message: 'Firma inválida.' } });
    }

    let evento;
    try {
      evento = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ error: { code: 'json_invalido', message: 'JSON inválido.' } });
    }
    res.status(200).json({ recibido: true });

    const videoId = typeof evento?.VideoGuid === 'string' ? evento.VideoGuid : null;
    if (!videoId || !bunny.enabled) return;
    try {
      const modulo = await Modulo.findOne({ 'video.bunny_id': videoId });
      if (!modulo) return;
      const info = await bunny.getVideo(videoId);
      modulo.video.estado = bunnyStatusToEstado(info);
      modulo.video.duracion_segundos = Math.round(Number(info.length) || 0);
      modulo.video.miniatura = bunny.thumbnailUrl(info) || modulo.video.miniatura;
      if (modulo.publicado && !videoListo(modulo)) modulo.publicado = false;
      await modulo.save();
      logger.info('Estado de video actualizado por Bunny', { moduloId: modulo.id, estado: modulo.video.estado });
    } catch (err) {
      logger.error('No se pudo procesar el webhook de Bunny', { err, videoId });
    }
  });

  return router;
}
