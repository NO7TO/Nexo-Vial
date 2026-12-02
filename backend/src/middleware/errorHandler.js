import { HttpError, defaultCode } from '../utils/httpError.js';

export function notFound(req, _res, next) {
  next(new HttpError(404, `No existe la ruta ${req.method} ${req.baseUrl}${req.path}`, { code: 'ruta_inexistente' }));
}

/** Respuesta de error uniforme: { error: { code, message, campos?, ...extra } } */
export function errorHandler({ logger, isProduction }) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    let status = Number(err.status || err.statusCode) || 500;
    let code = err instanceof HttpError ? err.code : undefined;
    let message = err.message;
    let details = err instanceof HttpError ? err.details : undefined;

    if (err.type === 'entity.parse.failed') {
      status = 400;
      code = 'json_invalido';
      message = 'El cuerpo de la solicitud no es JSON válido.';
    } else if (err.type === 'entity.too.large') {
      status = 413;
      message = 'La solicitud es demasiado grande.';
    } else if (err.name === 'CastError') {
      status = 400;
      code = 'dato_invalido';
      message = 'Alguno de los datos enviados no tiene un formato válido.';
    } else if (err.name === 'ValidationError' && err.errors) {
      status = 400;
      code = 'datos_invalidos';
      message = 'Revisá los datos ingresados.';
      details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, [v.message]]));
    } else if (err.code === 11000) {
      status = 409;
      code = 'duplicado';
      message = 'El registro ya existe.';
    } else if (!(err instanceof HttpError) && status === 404) {
      message = 'Recurso no encontrado.';
    }

    if (status >= 500) {
      logger.error('Error no controlado', { err, method: req.method, path: req.originalUrl.split('?')[0] });
      if (isProduction) message = 'Ocurrió un error inesperado. Intentá de nuevo en unos minutos.';
    }

    if (res.headersSent) return res.end();
    const extra = err instanceof HttpError && err.extra ? err.extra : {};
    return res.status(status).json({
      error: { ...extra, code: code ?? defaultCode(status), message, ...(details ? { campos: details } : {}) },
    });
  };
}
