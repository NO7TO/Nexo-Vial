import { Router } from 'express';
import { Curso } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { accountStatus, checkCourseAccess } from '../services/access.service.js';
import { accesosDe } from '../services/cursos.service.js';

export function createAccessRouter() {
  const router = Router();

  // checkAccess: para cada curso publicado, ¿el usuario actual puede cursarlo? (fecha actual < vencimiento)
  router.get('/', requireAuth, async (req, res) => {
    const [cursos, accesos] = await Promise.all([
      Curso.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean(),
      accesosDe(req.user._id),
    ]);
    res.json({
      cuenta: accountStatus(req.user),
      cursos: cursos.map((c) => ({
        curso: { id: String(c._id), slug: c.slug, titulo: c.titulo },
        ...checkCourseAccess(req.user, c, accesos.get(String(c._id))),
      })),
    });
  });

  return router;
}
