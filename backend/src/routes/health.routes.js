import { Router } from 'express';
import { isDbConnected } from '../config/db.js';

/** Para los health checks de la plataforma (Render, Heroku, balanceadores). */
export function createHealthRouter() {
  const router = Router();
  router.get('/', (_req, res) => {
    const db = isDbConnected();
    res.status(db ? 200 : 503).json({
      status: db ? 'ok' : 'degradado',
      db: db ? 'conectada' : 'desconectada',
      uptime_s: Math.round(process.uptime()),
    });
  });
  return router;
}
