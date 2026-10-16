import { Router } from 'express';
import { Video } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { serializeVideo, resolveBaseUrl } from '../services/video.service.js';

const notFound = () => new HttpError(404, 'No encontramos ese video.', { code: 'video_no_encontrado' });

/** Catálogo: solo metadatos. Las URLs de reproducción se obtienen por /api/access/videos/:id. */
export function createVideosRouter({ config, storage }) {
  const router = Router();

  router.get('/', requireAuth, async (req, res) => {
    const videos = await Video.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean();
    const baseUrl = resolveBaseUrl(req, config);
    res.json({ videos: videos.map((v) => serializeVideo(v, { storage, baseUrl })) });
  });

  router.get('/:id', requireAuth, validateObjectId(), async (req, res) => {
    const video = await Video.findOne({ _id: req.params.id, publicado: true }).lean();
    if (!video) throw notFound();
    res.json({ video: serializeVideo(video, { storage, baseUrl: resolveBaseUrl(req, config) }) });
  });

  return router;
}

/**
 * Streaming protegido (driver local). El <video> no puede mandar cabeceras propias,
 * así que la autorización viaja en un token firmado de corta duración (?token=...).
 * res.sendFile soporta Range (206 Partial Content), ETag y Last-Modified.
 */
export function createStreamRouter({ storage, tokens }) {
  const router = Router({ mergeParams: true });

  router.get('/', validateObjectId(), async (req, res, next) => {
    if (storage.driver !== 'local') throw notFound();

    const token = typeof req.query.token === 'string' ? req.query.token : '';
    try {
      tokens.verifyStream(token, req.params.id);
    } catch {
      throw new HttpError(401, 'El enlace del video venció o no es válido. Recargá la página.', { code: 'token_stream_invalido' });
    }

    const video = await Video.findOne({ _id: req.params.id, publicado: true }).lean();
    if (!video) throw notFound();
    const index = Number.parseInt(typeof req.query.f === 'string' ? req.query.f : '0', 10);
    const fuente = Number.isInteger(index) && index >= 0 ? video.fuentes[index] : undefined;
    if (!fuente) throw notFound();

    const file = storage.resolveVideoFile(fuente.archivo);
    res.set({
      'Cache-Control': 'private, max-age=3600',
      // El frontend puede estar en otro dominio (ej. sacsevi.com vs api.sacsevi.com).
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.type(fuente.tipo);
    res.sendFile(file, { dotfiles: 'deny' }, (err) => {
      if (!err || res.headersSent || err.code === 'ECONNABORTED' || err.code === 'ECONNRESET') return;
      next(
        err.status === 404 || err.code === 'ENOENT'
          ? new HttpError(404, 'Archivo de video no encontrado.', { code: 'archivo_no_encontrado' })
          : err,
      );
    });
  });

  return router;
}
