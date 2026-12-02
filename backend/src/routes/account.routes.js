import { Router } from 'express';
import { z } from 'zod';
import { Acceso, User, Progreso, Pago, Vinculo } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { clearSessionCookie, setSessionCookie } from '../auth/cookies.js';
import { accountStatus } from '../services/access.service.js';
import { HttpError } from '../utils/httpError.js';
import { passwordSchema } from './auth.routes.js';
import { cuposPorCurso, limpiarInstructoresDe } from '../services/instructor.service.js';

const updateSchema = z.object({
  nombre: z.string().trim().min(2, { error: 'Ingresá tu nombre (mínimo 2 caracteres).' }).max(80),
});

const contrasenaSchema = z.object({
  actual: z.string().max(200).optional(),
  nueva: passwordSchema,
});

const deleteSchema = z.object({
  confirmacion: z.literal('ELIMINAR', { error: 'Escribí ELIMINAR para confirmar.' }),
});

/** Derechos RGPD del usuario: acceso/portabilidad (export), rectificación (nombre) y supresión. */
export function createAccountRouter({ config, tokens, passwords, limiters, logger }) {
  const router = Router();
  router.use(requireAuth);

  router.get('/export', async (req, res) => {
    const user = await User.findById(req.user._id).lean();
    const [progresos, pagos, accesos, comoAlumno, comoInstructor] = await Promise.all([
      Progreso.find({ usuario: req.user._id }).populate('modulo', 'orden titulo').lean(),
      Pago.find({ usuario: req.user._id }).sort({ creado_en: -1 }).populate('curso', 'titulo').lean(),
      Acceso.find({ usuario: req.user._id }).populate('curso', 'titulo').lean(),
      Vinculo.find({ alumno: req.user._id }).populate('instructor', 'nombre email').populate('cursos', 'titulo').lean(),
      Vinculo.find({ instructor: req.user._id }).populate('alumno', 'nombre email').populate('cursos', 'titulo').lean(),
    ]);
    res.set('Content-Disposition', 'attachment; filename="nexovial-mis-datos.json"');
    res.json({
      generado_en: new Date().toISOString(),
      usuario: {
        id: String(user._id),
        nombre: user.nombre,
        email: user.email,
        proveedores: user.proveedores,
        vinculado_con_google: Boolean(user.google_id),
        rol: user.rol,
        activo: user.activo,
        fecha_desactivacion: user.fecha_desactivacion,
        ultimo_login: user.ultimo_login,
        privacidad: user.privacidad,
        creado_en: user.creado_en,
        actualizado_en: user.actualizado_en,
      },
      cuenta: accountStatus(req.user),
      accesos: accesos.map((a) => ({ curso: a.curso?.titulo ?? null, vence: a.fecha_expiracion, origen: a.origen })),
      avance: progresos.map((p) => ({
        modulo: p.modulo ? { orden: p.modulo.orden, titulo: p.modulo.titulo } : null,
        video_visto_en: p.video?.visto_en ?? null,
        aprobado_en: p.aprobado_en,
        intentos: (p.intentos ?? []).map((i) => ({ fecha: i.fecha, aciertos: i.aciertos, total: i.total, aprobado: i.aprobado })),
      })),
      pagos: pagos.map((p) => ({
        curso: p.curso?.titulo ?? null,
        concepto: p.concepto,
        monto: p.monto,
        moneda: p.moneda,
        estado: p.estado,
        metodo: p.metodo,
        creado_en: p.creado_en,
        acceso_hasta: p.acceso_hasta,
        ...(p.tipo === 'cupos' ? { accesos_comprados: p.cantidad } : {}),
      })),
      // Instructores que te anotaron (y ven tu avance en esos cursos).
      instructores: comoAlumno
        .filter((v) => v.instructor)
        .map((v) => ({ nombre: v.instructor.nombre, email: v.instructor.email, cursos: v.cursos.map((c) => c.titulo) })),
      ...(req.user.rol === 'instructor'
        ? {
            alumnos_anotados: comoInstructor
              .filter((v) => v.alumno)
              .map((v) => ({ nombre: v.alumno.nombre, email: v.alumno.email, cursos: v.cursos.map((c) => c.titulo) })),
            cupos: await cuposPorCurso(req.user._id),
          }
        : {}),
    });
  });

  // Cambiar la contraseña (o crear una, si la cuenta es solo de Google). Cierra las sesiones de los
  // otros dispositivos y renueva la de este.
  router.post('/contrasena', limiters.login, validate(contrasenaSchema), async (req, res) => {
    const { actual, nueva } = req.valid.body;
    const tieneContrasena = req.user.proveedores.includes('local');
    if (tieneContrasena && !(actual && (await passwords.verificar(req.user, actual)))) {
      throw new HttpError(400, 'La contraseña actual no es correcta.', {
        code: 'contrasena_incorrecta',
        details: { actual: ['La contraseña actual no es correcta.'] },
      });
    }
    const user = await passwords.cambiar(req.user, nueva);
    setSessionCookie(res, tokens.signSession(user), config);
    logger.info(tieneContrasena ? 'Contraseña cambiada' : 'Contraseña creada (cuenta de Google)', { userId: user.id });
    res.json({ user: user.toPublic(), cuenta: accountStatus(user) });
  });

  router.patch('/', validate(updateSchema), async (req, res) => {
    req.user.nombre = req.valid.body.nombre;
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  });

  router.delete('/', validate(deleteSchema), async (req, res) => {
    await Progreso.deleteMany({ usuario: req.user._id });
    await Acceso.deleteMany({ usuario: req.user._id });
    await limpiarInstructoresDe([req.user._id]);
    // Los cobros se conservan (obligación contable) pero sin datos personales.
    await Pago.updateMany({ usuario: req.user._id }, { $set: { usuario: null, email: null } });
    await User.deleteOne({ _id: req.user._id });
    clearSessionCookie(res, config);
    logger.info('Cuenta eliminada a pedido del usuario', { userId: req.user.id });
    res.status(204).end();
  });

  return router;
}
