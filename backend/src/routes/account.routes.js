import { Router } from 'express';
import { z } from 'zod';
import { User, Permission } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { clearSessionCookie } from '../auth/cookies.js';
import { checkUserAccess } from '../services/access.service.js';

const updateSchema = z.object({
  nombre: z.string().trim().min(2, { error: 'Ingresá tu nombre (mínimo 2 caracteres).' }).max(80),
});

const deleteSchema = z.object({
  confirmacion: z.literal('ELIMINAR', { error: 'Escribí ELIMINAR para confirmar.' }),
});

/** Derechos RGPD del usuario: acceso/portabilidad (export), rectificación (nombre) y supresión. */
export function createAccountRouter({ config, logger }) {
  const router = Router();
  router.use(requireAuth);

  router.get('/export', async (req, res) => {
    const user = await User.findById(req.user._id).lean();
    const permisos = await Permission.find({ usuario: req.user._id }).populate('video', 'titulo slug').lean();
    res.set('Content-Disposition', 'attachment; filename="sacsevi-mis-datos.json"');
    res.json({
      generado_en: new Date().toISOString(),
      usuario: {
        id: String(user._id),
        nombre: user.nombre,
        email: user.email,
        proveedores: user.proveedores,
        vinculado_con_google: Boolean(user.google_id),
        rol: user.rol,
        fecha_expiracion: user.fecha_expiracion,
        activo: user.activo,
        fecha_desactivacion: user.fecha_desactivacion,
        ultimo_login: user.ultimo_login,
        privacidad: user.privacidad,
        creado_en: user.creado_en,
        actualizado_en: user.actualizado_en,
      },
      acceso: checkUserAccess(req.user),
      permisos: permisos.map((p) => ({
        video: p.video ? { titulo: p.video.titulo, slug: p.video.slug } : null,
        expira_en: p.expira_en,
        otorgado_en: p.otorgado_en,
      })),
    });
  });

  router.patch('/', validate(updateSchema), async (req, res) => {
    req.user.nombre = req.valid.body.nombre;
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  });

  router.delete('/', validate(deleteSchema), async (req, res) => {
    await Permission.deleteMany({ usuario: req.user._id });
    await User.deleteOne({ _id: req.user._id });
    clearSessionCookie(res, config);
    logger.info('Cuenta eliminada a pedido del usuario', { userId: req.user.id });
    res.status(204).end();
  });

  return router;
}
