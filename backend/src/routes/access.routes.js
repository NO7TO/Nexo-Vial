import { Router } from 'express';
import { Video, Permission } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { checkUserAccess, checkVideoAccess } from '../services/access.service.js';
import { resolveBaseUrl } from '../services/video.service.js';
import { minDate } from '../utils/dates.js';

export function createAccessRouter({ config, storage, tokens }) {
  const router = Router();

  // checkAccess: ¿el usuario actual tiene acceso vigente? (fecha actual < fecha_expiracion)
  router.get('/', requireAuth, (req, res) => {
    res.json(checkUserAccess(req.user));
  });

  // Acceso a un video puntual. Si hay acceso, devuelve también las fuentes reproducibles
  // (URLs con token de streaming o URLs prefirmadas de S3) válidas por unas horas.
  router.get('/videos/:id', requireAuth, validateObjectId(), async (req, res) => {
    const video = await Video.findOne({ _id: req.params.id, publicado: true }).lean();
    if (!video) throw new HttpError(404, 'No encontramos ese video.', { code: 'video_no_encontrado' });

    const permiso = video.acceso === 'restringido' ? await Permission.findOne({ usuario: req.user._id, video: video._id }).lean() : null;
    const result = checkVideoAccess({ user: req.user, video, permiso });
    if (!result.tiene_acceso) return res.json({ ...result, fuentes: [], fuentes_expiran_en: null });

    const now = new Date();
    const limites = [new Date(now.getTime() + config.storage.streamTokenMinutes * 60_000)];
    if (result.rol !== 'admin') limites.push(req.user.fecha_expiracion);
    if (permiso?.expira_en) limites.push(permiso.expira_en);
    const expiresAt = minDate(...limites);

    const baseUrl = resolveBaseUrl(req, config);
    const token = storage.needsStreamToken ? tokens.signStream({ userId: req.user.id, videoId: video._id, expiresAt }) : null;
    const expiresInSeconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000);
    const fuentes = await Promise.all(
      video.fuentes.map(async (fuente, index) => ({
        url: await storage.sourceUrl({ baseUrl, video, index, token, expiresInSeconds }),
        tipo: fuente.codecs ? `${fuente.tipo}; codecs="${fuente.codecs}"` : fuente.tipo,
      })),
    );

    return res.json({ ...result, fuentes, fuentes_expiran_en: expiresAt.toISOString() });
  });

  return router;
}
