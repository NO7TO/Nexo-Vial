import { rateLimit } from 'express-rate-limit';

const MENSAJE = 'Demasiadas solicitudes desde tu conexión. Esperá unos minutos e intentá de nuevo.';

/**
 * Límites por IP. Con varias instancias de la API, pasá un `storeFactory` (Redis)
 * para que todas compartan los contadores; sin él se usa memoria local.
 * Detrás de un proxy (Render, Heroku, Nginx) configurá TRUST_PROXY=1 para ver la IP real.
 */
export function createRateLimiters(config, { storeFactory } = {}) {
  const windowMs = config.rateLimit.windowMinutes * 60_000;
  const make = (name, options) =>
    rateLimit({
      windowMs,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      identifier: name,
      ...(storeFactory ? { store: storeFactory(name) } : {}),
      handler: (_req, res, _next, opts) => {
        res.status(opts.statusCode).json({ error: { code: 'demasiadas_solicitudes', message: MENSAJE } });
      },
      ...options,
    });

  return {
    // Toda la API (salvo streaming y miniaturas, que tienen su propio límite).
    api: make('api', { limit: config.rateLimit.max }),
    // Login: solo cuentan los intentos fallidos (protección contra fuerza bruta).
    login: make('login', { limit: config.rateLimit.authMax, skipSuccessfulRequests: true }),
    // Registro: cuentan todos los intentos (evita altas masivas).
    register: make('register', { limit: config.rateLimit.authMax }),
    // «¿Olvidaste tu contraseña?» y enlaces de restablecimiento (evita usar el sitio para mandar emails en masa).
    reset: make('reset', { limit: config.rateLimit.authMax }),
    // El reproductor hace muchos pedidos parciales (Range) por cada video.
    media: make('media', { limit: config.rateLimit.streamMax }),
  };
}

/** Store compartido en Redis (opcional, para escalado horizontal). */
export async function createRedisStoreFactory(redisUrl, logger) {
  const { createClient } = await import('redis');
  const { RedisStore } = await import('rate-limit-redis');
  const client = createClient({ url: redisUrl });
  client.on('error', (err) => logger?.error('Error de Redis (rate limit)', { err }));
  await client.connect();
  logger?.info('Rate limit usando Redis compartido');
  return {
    client,
    storeFactory: (name) => new RedisStore({ prefix: `rl:${name}:`, sendCommand: (...args) => client.sendCommand(args) }),
  };
}
