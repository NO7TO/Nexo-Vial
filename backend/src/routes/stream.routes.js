import { Router } from 'express';
import { Modulo } from '../models/index.js';
import { validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

const notFound = () => new HttpError(404, 'No encontramos ese video.', { code: 'video_no_encontrado' });

/**
 * Streaming protegido de los videos locales (ejemplos y desarrollo). El <video> no puede mandar
 * cabeceras propias, así que la autorización viaja en un token firmado de corta duración (?token=...).
 * res.sendFile soporta Range (206 Partial Content), ETag y Last-Modified.
 * En producción los videos se sirven desde Bunny Stream.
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

    const modulo = await Modulo.findById(req.params.id).lean();
    if (!modulo || modulo.video?.proveedor !== 'local') throw notFound();
    const index = Number.parseInt(typeof req.query.f === 'string' ? req.query.f : '0', 10);
    const fuente = Number.isInteger(index) && index >= 0 ? modulo.video.fuentes[index] : undefined;
    if (!fuente) throw notFound();

    const file = storage.resolveVideoFile(fuente.archivo);
    res.set({ 'Cache-Control': 'private, max-age=3600', 'Cross-Origin-Resource-Policy': 'cross-origin' });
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
