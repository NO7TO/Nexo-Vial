import { Router } from 'express';
import { z } from 'zod';
import { Pago, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { checkUserAccess } from '../services/access.service.js';
import { serializePago } from '../services/payment.service.js';

const confirmarSchema = z.object({
  pago_id: z.string().regex(/^[a-f0-9]{24}$/i),
  payment_id: z
    .string()
    .regex(/^\d{1,30}$/)
    .optional(),
});

export function createPaymentsRouter({ payments }) {
  const router = Router();
  router.use(requireAuth);

  // Inicia la compra: devuelve la URL de Mercado Pago a la que hay que redirigir.
  router.post('/checkout', async (req, res) => {
    const { pago_id: pagoId, url } = await payments.startCheckout(req.user);
    res.status(201).json({ pago_id: pagoId, url });
  });

  // Al volver de Mercado Pago: consulta el pago y, si está aprobado, habilita el acceso.
  router.post('/confirmar', validate(confirmarSchema), async (req, res) => {
    const pago = await payments.confirmForUser(req.user, { pagoId: req.valid.body.pago_id, paymentId: req.valid.body.payment_id });
    const user = await User.findById(req.user._id);
    res.json({ pago: serializePago(pago), acceso: checkUserAccess(user) });
  });

  router.get('/', async (req, res) => {
    const pagos = await Pago.find({ usuario: req.user._id }).sort({ creado_en: -1 }).limit(50).lean();
    res.json({ pagos: pagos.map(serializePago) });
  });

  return router;
}
