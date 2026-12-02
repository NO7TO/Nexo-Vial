import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import { createTokenService } from './services/token.service.js';
import { createUserService } from './services/user.service.js';
import { createLocalStorage } from './services/storage/index.js';
import { createBunnyService } from './services/bunny.service.js';
import { createMercadoPagoService } from './services/mercadopago.service.js';
import { createPaymentService } from './services/payment.service.js';
import { createEmailService } from './services/email.service.js';
import { createPasswordService } from './services/password.service.js';
import { createInstructorService } from './services/instructor.service.js';
import { createPassport } from './auth/passport.js';
import { authenticate } from './middleware/auth.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { originGuard, noStore, requestLogger } from './middleware/security.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createCursosRouter, createModulosRouter } from './routes/course.routes.js';
import { createStreamRouter } from './routes/stream.routes.js';
import { createPanelRouter } from './routes/panel.routes.js';
import { createPaymentsRouter } from './routes/payments.routes.js';
import { createWebhooksRouter } from './routes/webhooks.routes.js';
import { createAccessRouter } from './routes/access.routes.js';
import { createAccountRouter } from './routes/account.routes.js';
import { createInstructorRouter } from './routes/instructor.routes.js';
import { silentLogger } from './utils/logger.js';

// Orígenes externos que usa el frontend: reproductor y miniaturas de Bunny Stream y subida de videos (TUS).
const BUNNY_PLAYER = ['https://player.mediadelivery.net', 'https://iframe.mediadelivery.net'];
const BUNNY_CDN = 'https://*.b-cdn.net';
const BUNNY_UPLOAD = 'https://video.bunnycdn.com';

/**
 * Construye la aplicación Express. No abre conexiones ni puertos: server.js se encarga,
 * y los tests crean apps aisladas con su propia configuración.
 */
export function createApp(config, deps = {}) {
  const logger = deps.logger ?? silentLogger;
  const storage = deps.storage ?? createLocalStorage({ mediaDir: config.storage.mediaDir });
  const tokens = deps.tokens ?? createTokenService(config);
  const userService = deps.userService ?? createUserService(config);
  const bunny = deps.bunny ?? createBunnyService(config);
  const mercadopago = deps.mercadopago ?? createMercadoPagoService(config);
  const mailer = deps.mailer ?? createEmailService(config, { logger });
  const passwords = createPasswordService({ config, mailer, logger });
  const instructores = createInstructorService({ config, mailer, passwords, logger });
  const payments = deps.payments ?? createPaymentService({ config, mercadopago, instructores, logger });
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
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:', BUNNY_CDN],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'", BUNNY_UPLOAD],
          frameSrc: BUNNY_PLAYER,
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: config.isProduction ? [] : null,
        },
      },
    }),
  );
  app.use(requestLogger(logger));
  app.use(
    cors({
      origin: config.allowedOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );
  // Bunny firma el cuerpo crudo de sus webhooks: se lee antes que el parser JSON.
  app.use('/api/webhooks/bunny', express.raw({ type: () => true, limit: '64kb' }));
  // Las preguntas de un módulo pueden ocupar varios KB.
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(originGuard(config.allowedOrigins));

  // --- Rutas sin sesión ---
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
  app.use('/api/modulos/:id/stream', limiters.media, createStreamRouter({ storage, tokens }));
  app.use('/api/webhooks', limiters.api, noStore, createWebhooksRouter({ mercadopago, payments, bunny, logger }));

  // --- API con límite por IP y sesión ---
  app.use('/api', limiters.api, noStore, authenticate({ config, tokens, logger }));
  app.use('/api/auth', createAuthRouter({ config, tokens, userService, passwords, mailer, passport, limiters, logger }));
  app.use('/api/cursos', createCursosRouter({ config, storage }));
  app.use('/api/modulos', createModulosRouter({ config, storage, tokens, bunny }));
  app.use('/api/panel', createPanelRouter({ config, storage, bunny, passwords, mailer, instructores, logger }));
  app.use('/api/instructor', createInstructorRouter({ config, instructores, payments, logger }));
  app.use('/api/pagos', createPaymentsRouter({ payments, mailer }));
  app.use('/api/access', createAccessRouter({ config }));
  app.use('/api/account', createAccountRouter({ config, tokens, passwords, limiters, logger }));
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
