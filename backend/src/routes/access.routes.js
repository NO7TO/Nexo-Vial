import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { checkUserAccess } from '../services/access.service.js';

export function createAccessRouter() {
  const router = Router();

  // checkAccess: ¿el usuario actual tiene acceso vigente al curso? (fecha actual < fecha_expiracion)
  router.get('/', requireAuth, (req, res) => {
    res.json(checkUserAccess(req.user));
  });

  return router;
}
