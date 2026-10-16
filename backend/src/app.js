import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import { createTokenService } from './services/token.service.js';
import { createUserService } from './services/user.service.js';
import { createLocalStorage } from './services/storage/index.js';
import { createPassport } from './auth/passport.js';
import { authenticate } from './middleware/auth.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { originGuard, noStore, requestLogger } from './middleware/security.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createVideosRouter, createStreamRouter } from './routes/videos.routes.js';
import { createAccessRouter } from './routes/access.routes.js';
import { createAccountRouter } from './routes/account.routes.js';
import { silentLogger } from './utils/logger.js';

/**
 * Construye la aplicación Express. No abre conexiones ni puertos: server.js se encarga,
 * y los tests crean apps aisladas con su propia configuración.
 */
export function createApp(config, deps = {}) {
  const logger = deps.logger ?? silentLogger;
  const storage = deps.storage ?? createLocalStorage({ mediaDir: config.storage.mediaDir });
  const tokens = deps.tokens ?? createTokenService(config);
  const userService = deps.userService ?? createUserService(config);
  const passport = deps.passport === undefined ? createPassport({ config, userService, logger }) : deps.passport;
  const limiters = createRateLimiters(config, { storeFactory: deps.rateLimitStoreFactory });

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(
    helmet({
      // Por defecto las respuestas solo se pueden incrustar desde el mismo sitio;
      // las rutas de video/miniaturas lo amplían a cross-origin.
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(requestLogger(logger));
  app.use(
    cors({
      origin: config.allowedOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(originGuard(config.allowedOrigins));

  // --- Rutas sin límite general ni sesión ---
  app.use('/api/health', createHealthRouter());
  app.use(
    '/api/media/thumbs',
    limiters.media,
    express.static(storage.thumbsDir, {
      fallthrough: false,
      maxAge: '7d',
      setHeaders: (res) => res.set('Cross-Origin-Resource-Policy', 'cross-origin'),
    }),
  );
  app.use('/api/videos/:id/stream', limiters.media, createStreamRouter({ storage, tokens }));

  // --- API con límite por IP y sesión ---
  app.use('/api', limiters.api, noStore, authenticate({ config, tokens }));
  app.use('/api/auth', createAuthRouter({ config, tokens, userService, passport, limiters, logger }));
  app.use('/api/videos', createVideosRouter({ config, storage }));
  app.use('/api/access', createAccessRouter({ config, storage, tokens }));
  app.use('/api/account', createAccountRouter({ config, logger }));
  app.use('/api', notFound);

  // Opcional: servir el build del frontend desde la misma app (despliegue en un único servicio).
  if (config.staticDir) {
    // Los archivos de /assets llevan hash en el nombre: se pueden cachear para siempre.
    app.use('/assets', express.static(path.join(config.staticDir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(config.staticDir, 'index.html')));
  }

  app.use(errorHandler({ logger, isProduction: config.isProduction }));
  return app;
}
