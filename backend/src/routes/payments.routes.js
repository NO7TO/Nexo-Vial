import { Router } from 'express';
import { z } from 'zod';
import { Acceso, Curso, Pago, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { checkCourseAccess } from '../services/access.service.js';
import { findCurso } from '../services/cursos.service.js';
import { serializePago } from '../services/payment.service.js';
import { cuposPorCurso } from '../services/instructor.service.js';

const checkoutSchema = z.object({
  // id o slug del curso que se compra
  curso: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/i),
});

const confirmarSchema = z.object({
  pago_id: z.string().regex(/^[a-f0-9]{24}$/i),
  payment_id: z
    .string()
    .regex(/^\d{1,30}$/)
    .optional(),
});

export function createPaymentsRouter({ payments, mailer }) {
  const router = Router();
  router.use(requireAuth);

  // Inicia la compra de un curso: devuelve la URL de Mercado Pago a la que hay que redirigir.
  router.post('/checkout', validate(checkoutSchema), async (req, res) => {
    const curso = await findCurso(req.valid.body.curso);
    const { pago_id: pagoId, url } = await payments.startCheckout(req.user, curso);
    res.status(201).json({ pago_id: pagoId, url });
  });

  // Al volver de Mercado Pago: consulta el pago y, si está aprobado, habilita el acceso a ese curso.
  router.post('/confirmar', validate(confirmarSchema), async (req, res) => {
    const pago = await payments.confirmForUser(req.user, { pagoId: req.valid.body.pago_id, paymentId: req.valid.body.payment_id });
    const [user, curso] = await Promise.all([User.findById(req.user._id), pago.curso ? Curso.findById(pago.curso).lean() : null]);
    const acceso = curso ? checkCourseAccess(user, curso, await Acceso.findOne({ usuario: user._id, curso: curso._id }).lean()) : null;
    // Compra de un instructor: cuántos cupos de ese curso le quedan disponibles.
    const cupos =
      pago.tipo === 'cupos' && curso
        ? {
            ...((await cuposPorCurso(user._id))[String(curso._id)] ?? { disponibles: 0, asignados: 0 }),
            email_habilitado: Boolean(mailer?.enabled),
          }
        : null;
    res.json({
      pago: serializePago(curso ? { ...pago.toObject(), curso } : pago),
      curso: curso ? { id: String(curso._id), slug: curso.slug, titulo: curso.titulo } : null,
      acceso,
      cupos,
    });
  });

  router.get('/', async (req, res) => {
    const pagos = await Pago.find({ usuario: req.user._id }).sort({ creado_en: -1 }).limit(50).populate('curso', 'slug titulo').lean();
    res.json({ pagos: pagos.map(serializePago) });
  });

  return router;
}
