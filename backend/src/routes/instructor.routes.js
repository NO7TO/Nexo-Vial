// Área de los instructores (escuelas o instructores de manejo que compran accesos para sus alumnos).
import { Router } from 'express';
import { z } from 'zod';
import { Pago, sePuedeComprar } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { findCurso } from '../services/cursos.service.js';
import { MAX_ALUMNOS_POR_VEZ, MAX_CUPOS_POR_COMPRA } from '../services/instructor.service.js';
import { HttpError } from '../utils/httpError.js';

const email = z
  .string({ error: 'Ingresá el email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Ingresá un email válido.' }).max(254, { error: 'El email es demasiado largo.' }));
const nombre = z
  .string({ error: 'Ingresá el nombre.' })
  .trim()
  .min(2, { error: 'Ingresá el nombre (mínimo 2 caracteres).' })
  .max(80, { error: 'El nombre es demasiado largo.' });
const curso = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/i);

const inscripcionSchema = z.object({
  curso,
  alumnos: z
    .array(z.object({ nombre, email }))
    .min(1, { error: 'Agregá al menos un alumno.' })
    .max(MAX_ALUMNOS_POR_VEZ, { error: `Podés anotar hasta ${MAX_ALUMNOS_POR_VEZ} alumnos por vez.` }),
});
const cuposSchema = z.object({
  curso,
  cantidad: z.coerce
    .number()
    .int({ error: 'Ingresá una cantidad entera.' })
    .min(1, { error: 'Comprá al menos 1 acceso.' })
    .max(MAX_CUPOS_POR_COMPRA, { error: `Podés comprar hasta ${MAX_CUPOS_POR_COMPRA} accesos por vez.` }),
});
const invitacionSchema = z.object({ enviar: z.boolean().optional().default(false) });
const corregirSchema = z
  .object({ nombre: nombre.optional(), email: email.optional() })
  .refine((d) => d.nombre || d.email, { error: 'Indicá el nombre o el email.' });

export function createInstructorRouter({ config, instructores, payments, logger }) {
  const router = Router();
  router.use(requireRole('instructor'), (req, _res, next) => {
    if (!req.user.activo) {
      return next(new HttpError(403, 'Tu cuenta está desactivada. Escribinos para reactivarla.', { code: 'usuario_inactivo' }));
    }
    return next();
  });

  /** Curso publicado que se puede vender (o gratis, para anotar sin cupos). */
  async function cursoParaAnotar(idOSlug) {
    const c = await findCurso(idOSlug);
    if (!c.publicado) throw new HttpError(404, 'No encontramos ese curso.', { code: 'curso_no_encontrado' });
    if (!c.gratis && !sePuedeComprar(c)) {
      throw new HttpError(409, 'El precio de este curso todavía no está definido.', { code: 'precio_no_definido' });
    }
    return c;
  }

  router.get('/', async (req, res) => {
    res.json(await instructores.resumen(req.user));
  });

  // Anota alumnos en un curso. Usa primero los cupos disponibles; los que no tienen cupo se pagan
  // en ese momento (devuelve la URL de Mercado Pago) y se anotan cuando se aprueba el pago.
  router.post('/inscripciones', validate(inscripcionSchema), async (req, res) => {
    const c = await cursoParaAnotar(req.valid.body.curso);
    const vistos = new Set();
    const alumnos = req.valid.body.alumnos.filter((a) => !vistos.has(a.email) && vistos.add(a.email));
    const { inscriptos, sinCupo } = await instructores.inscribirConCupos({ instructor: req.user, curso: c, alumnos });

    let pago = null;
    let errorPago = null;
    if (sinCupo.length > 0) {
      try {
        pago = await payments.startCheckoutCupos(req.user, c, { cantidad: sinCupo.length, alumnos: sinCupo });
      } catch (err) {
        // Los anotados con cupo ya quedaron: se informa el problema del pago sin perderlos.
        if (!(err instanceof HttpError)) logger.error('No se pudo iniciar el pago de los alumnos sin cupo', { err });
        errorPago = { code: err.code ?? 'error', message: err instanceof HttpError ? err.message : 'No pudimos iniciar el pago.' };
      }
    }
    res.status(201).json({
      inscriptos,
      pendientes: sinCupo,
      pago,
      error_pago: errorPago,
      pagos_habilitados: config.mercadopago.enabled,
    });
  });

  // Compra un paquete de accesos (cupos) para anotar alumnos más adelante.
  router.post('/cupos', validate(cuposSchema), async (req, res) => {
    const c = await findCurso(req.valid.body.curso);
    const r = await payments.startCheckoutCupos(req.user, c, { cantidad: req.valid.body.cantidad });
    res.status(201).json(r);
  });

  // Un pago de cupos que no se completó (rechazado, cancelado o abandonado): se vuelve a intentar
  // con los mismos alumnos y la misma cantidad.
  router.post('/pagos/:id/reintentar', validateObjectId(), async (req, res) => {
    const anterior = await Pago.findOne({ _id: req.params.id, usuario: req.user._id, tipo: 'cupos' });
    if (!anterior) throw new HttpError(404, 'No encontramos ese pago.', { code: 'pago_no_encontrado' });
    if (anterior.acceso_otorgado_en || ['aprobado', 'en_proceso'].includes(anterior.estado)) {
      throw new HttpError(409, 'Ese pago ya se aprobó o está en proceso: no hace falta repetirlo.', { code: 'pago_en_curso' });
    }
    const c = await findCurso(String(anterior.curso));
    const r = await payments.startCheckoutCupos(req.user, c, {
      cantidad: anterior.cantidad,
      alumnos: anterior.alumnos.map((a) => ({ nombre: a.nombre, email: a.email })),
    });
    res.status(201).json(r);
  });

  router.get('/alumnos/:id', validateObjectId(), async (req, res) => {
    res.json(await instructores.alumno(req.user, req.params.id));
  });

  // Invitación de un alumno que todavía no activó su cuenta: reenviarla por email o copiar el enlace.
  router.post('/alumnos/:id/invitacion', validateObjectId(), validate(invitacionSchema), async (req, res) => {
    res.json(await instructores.invitacion(req.user, req.params.id, req.valid.body));
  });

  // Corregir nombre o email (solo mientras la cuenta no se activó).
  router.patch('/alumnos/:id', validateObjectId(), validate(corregirSchema), async (req, res) => {
    res.json(await instructores.corregir(req.user, req.params.id, req.valid.body));
  });

  return router;
}
