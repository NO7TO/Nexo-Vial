import mongoose from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../utils/httpError.js';

/**
 * Valida req.body / req.query / req.params con un esquema zod y deja el resultado en req.valid.
 * (En Express 5 req.query es de solo lectura, por eso no se sobrescribe.)
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      return next(
        new HttpError(400, 'Revisá los datos ingresados.', {
          code: 'datos_invalidos',
          details: z.flattenError(result.error).fieldErrors,
        }),
      );
    }
    req.valid = { ...req.valid, [source]: result.data };
    return next();
  };
}

/** Rechaza ids que no sean ObjectId válidos antes de consultar la base. */
export function validateObjectId(param = 'id') {
  return (req, _res, next) => {
    const value = req.params[param];
    if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) {
      return next(new HttpError(404, 'No encontramos ese video.', { code: 'video_no_encontrado' }));
    }
    return next();
  };
}
