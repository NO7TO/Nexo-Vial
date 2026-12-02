// Configuración de la API, validada con zod a partir de variables de entorno.
// Todas las variables están documentadas en backend/.env.example.
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const TRUE_VALUES = ['1', 'true', 'yes', 'si', 'sí', 'on'];

const bool = (defaultValue) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? defaultValue : TRUE_VALUES.includes(v.trim().toLowerCase())));

const csv = z
  .string()
  .optional()
  .transform((v) =>
    v
      ? v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
  );

const emptyToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/nexovial'),

  // Secreto maestro: de él se derivan las claves de sesión, de streaming y de la cookie OAuth.
  JWT_SECRET: optionalString,

  FRONTEND_URL: z.url().default('http://localhost:5173'),
  CORS_ORIGINS: csv,
  PUBLIC_API_URL: optionalUrl,
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  SESSION_COOKIE_NAME: z.string().default('nexovial_sesion'),
  SESSION_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_SECURE: optionalString,
  COOKIE_DOMAIN: optionalString,
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  ACCESS_DAYS: z.coerce.number().int().positive().default(90),
  PRIVACY_POLICY_VERSION: z.string().default('2026-12'),

  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_CALLBACK_URL: optionalUrl,

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_DIR: z.string().default('./media'),
  STREAM_TOKEN_MINUTES: z.coerce.number().int().positive().default(120),
  S3_BUCKET: optionalString,
  S3_REGION: z.string().default('us-east-1'),
  S3_ENDPOINT: optionalUrl,
  S3_PREFIX: z.string().default(''),
  S3_FORCE_PATH_STYLE: bool(false),

  ENABLE_CRON: bool(true),
  CRON_EXPIRE_SCHEDULE: z.string().default('0 3 * * *'),
  CRON_TZ: z.string().default('America/Montevideo'),
  PURGE_AFTER_DAYS: z.coerce.number().int().min(0).default(0),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().positive().default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  STREAM_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(3000),
  REDIS_URL: optionalString,

  STATIC_DIR: optionalString,
  SEED_ON_START: bool(false),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),

  // Emails que reciben el rol admin al ingresar (para crear el primer administrador sin terminal).
  ADMIN_EMAILS: csv,

  // Curso: valores iniciales. Después se cambian desde el panel de admin (Ajustes).
  CURSO_TITULO: z.string().trim().min(1).max(120).default('Capacitación a instructores de escuelas de conducir'),
  CURSO_PRECIO: z.coerce.number().min(0).default(0),
  CURSO_MONEDA: z.enum(['UYU', 'USD']).default('UYU'),
  // Porcentaje del video que hay que ver para habilitar las preguntas.
  VIDEO_MINIMO_VISTO: z.coerce.number().int().min(1).max(100).default(90),

  // Bunny Stream (videos de los módulos)
  BUNNY_LIBRARY_ID: optionalString,
  BUNNY_API_KEY: optionalString,
  BUNNY_TOKEN_KEY: optionalString,
  BUNNY_CDN_HOSTNAME: optionalString,
  BUNNY_WEBHOOK_SECRET: optionalString,

  // Mercado Pago (Checkout Pro)
  MP_ACCESS_TOKEN: optionalString,
  MP_WEBHOOK_SECRET: optionalString,
  MP_STATEMENT_DESCRIPTOR: z.string().trim().max(22).default('NEXOVIAL'),

  // Emails (enlaces para restablecer la contraseña). Con el correo de nexovial.site en Hostinger:
  // SMTP_HOST=smtp.hostinger.com, SMTP_PORT=465, usuario = la dirección completa.
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: optionalString,
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  EMAIL_FROM: optionalString,
  // Solo desarrollo: en lugar de enviar los emails, los muestra en el log (se ignora en producción).
  EMAIL_LOG: bool(false),
  // Minutos que dura el enlace que se pide con «¿Olvidaste tu contraseña?».
  RESET_MINUTOS: z.coerce.number().int().min(5).max(1440).default(60),
});

/** Carga backend/.env (si existe) sin pisar variables ya definidas en el entorno. */
export function loadDotEnv(file = path.join(BACKEND_ROOT, '.env')) {
  if (existsSync(file)) process.loadEnvFile(file);
}

function resolveSecret(value, { isProduction, warn }) {
  if (value && value.length >= 32) return value;
  if (isProduction) {
    throw new Error('JWT_SECRET es obligatorio en producción y debe tener al menos 32 caracteres.');
  }
  if (value) warn?.('JWT_SECRET tiene menos de 32 caracteres; usá uno más largo.');
  if (!value) {
    warn?.('JWT_SECRET no está definido: se generó uno temporal (las sesiones se pierden al reiniciar).');
    return crypto.randomBytes(48).toString('base64url');
  }
  return value;
}

/**
 * Parsea y valida la configuración. Recibe un objeto tipo `process.env`
 * para poder construir configuraciones aisladas en los tests.
 */
export function loadConfig(env = process.env, { warn = (m) => console.warn(`[config] ${m}`) } = {}) {
  // Despliegue en un único servicio de Render (la API sirve también el frontend): si no se
  // definió FRONTEND_URL, se usa la URL pública que Render asigna al servicio.
  const source =
    emptyToUndefined(env.FRONTEND_URL) === undefined && emptyToUndefined(env.STATIC_DIR) && emptyToUndefined(env.RENDER_EXTERNAL_URL)
      ? { ...env, FRONTEND_URL: env.RENDER_EXTERNAL_URL }
      : env;
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const detalle = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida:\n${detalle}`);
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === 'production';
  const isTest = e.NODE_ENV === 'test';

  const secret = resolveSecret(e.JWT_SECRET, { isProduction, warn: isTest ? undefined : warn });

  const frontendUrl = e.FRONTEND_URL.replace(/\/+$/, '');
  const publicApiUrl = e.PUBLIC_API_URL ? e.PUBLIC_API_URL.replace(/\/+$/, '') : undefined;
  const allowedOrigins = [...new Set([frontendUrl, ...e.CORS_ORIGINS].map((u) => new URL(u).origin))];

  const sameSite = e.COOKIE_SAMESITE;
  const secureCookies =
    sameSite === 'none' ? true : e.COOKIE_SECURE !== undefined ? TRUE_VALUES.includes(e.COOKIE_SECURE.toLowerCase()) : isProduction;

  const googleCallbackUrl = e.GOOGLE_CALLBACK_URL ?? `${publicApiUrl ?? frontendUrl}/api/auth/google/callback`;
  const googleEnabled = Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);

  if (e.STORAGE_DRIVER === 's3' && !e.S3_BUCKET) {
    throw new Error('STORAGE_DRIVER=s3 requiere S3_BUCKET.');
  }

  const bunnyEnabled = Boolean(e.BUNNY_LIBRARY_ID && e.BUNNY_API_KEY);
  const publicUrl = publicApiUrl ?? frontendUrl;

  return Object.freeze({
    env: e.NODE_ENV,
    isProduction,
    isTest,
    port: e.PORT,
    mongodbUri: e.MONGODB_URI,
    secret,
    frontendUrl,
    publicApiUrl,
    allowedOrigins,
    trustProxy: e.TRUST_PROXY,
    logLevel: e.LOG_LEVEL,
    staticDir: e.STATIC_DIR ? path.resolve(BACKEND_ROOT, e.STATIC_DIR) : undefined,
    seedOnStart: e.SEED_ON_START,
    bcryptRounds: e.BCRYPT_ROUNDS,
    accessDays: e.ACCESS_DAYS,
    privacyPolicyVersion: e.PRIVACY_POLICY_VERSION,
    session: Object.freeze({
      cookieName: e.SESSION_COOKIE_NAME,
      days: e.SESSION_DAYS,
      sameSite,
      secure: secureCookies,
      domain: e.COOKIE_DOMAIN,
    }),
    google: Object.freeze({
      enabled: googleEnabled,
      clientId: e.GOOGLE_CLIENT_ID,
      clientSecret: e.GOOGLE_CLIENT_SECRET,
      callbackUrl: googleCallbackUrl,
    }),
    storage: Object.freeze({
      driver: e.STORAGE_DRIVER,
      mediaDir: path.resolve(BACKEND_ROOT, e.MEDIA_DIR),
      streamTokenMinutes: e.STREAM_TOKEN_MINUTES,
      s3: Object.freeze({
        bucket: e.S3_BUCKET,
        region: e.S3_REGION,
        endpoint: e.S3_ENDPOINT,
        prefix: e.S3_PREFIX,
        forcePathStyle: e.S3_FORCE_PATH_STYLE,
      }),
    }),
    cron: Object.freeze({
      enabled: e.ENABLE_CRON,
      schedule: e.CRON_EXPIRE_SCHEDULE,
      timezone: e.CRON_TZ,
      purgeAfterDays: e.PURGE_AFTER_DAYS,
    }),
    rateLimit: Object.freeze({
      windowMinutes: e.RATE_LIMIT_WINDOW_MINUTES,
      max: e.RATE_LIMIT_MAX,
      authMax: e.AUTH_RATE_LIMIT_MAX,
      streamMax: e.STREAM_RATE_LIMIT_MAX,
      redisUrl: e.REDIS_URL,
    }),
    adminEmails: Object.freeze(e.ADMIN_EMAILS.map((m) => m.toLowerCase())),
    publicUrl,
    curso: Object.freeze({
      titulo: e.CURSO_TITULO,
      precio: e.CURSO_PRECIO,
      moneda: e.CURSO_MONEDA,
      diasAcceso: e.ACCESS_DAYS,
      minimoVisto: e.VIDEO_MINIMO_VISTO,
    }),
    bunny: Object.freeze({
      enabled: bunnyEnabled,
      libraryId: e.BUNNY_LIBRARY_ID,
      apiKey: e.BUNNY_API_KEY,
      tokenKey: e.BUNNY_TOKEN_KEY,
      cdnHostname: e.BUNNY_CDN_HOSTNAME?.replace(/^https?:\/\//, '').replace(/\/+$/, ''),
      webhookSecret: e.BUNNY_WEBHOOK_SECRET,
    }),
    email: Object.freeze({
      smtp: Object.freeze({
        host: e.SMTP_HOST,
        port: e.SMTP_PORT,
        secure: e.SMTP_SECURE !== undefined ? TRUE_VALUES.includes(e.SMTP_SECURE.toLowerCase()) : e.SMTP_PORT === 465,
        user: e.SMTP_USER,
        pass: e.SMTP_PASS,
      }),
      smtpEnabled: Boolean(e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS),
      from: e.EMAIL_FROM ?? (e.SMTP_USER ? `Nexo Vial <${e.SMTP_USER}>` : 'Nexo Vial <no-responder@localhost>'),
      // Los enlaces de restablecimiento nunca se escriben en el log en producción.
      log: e.EMAIL_LOG && !isProduction,
      resetMinutes: e.RESET_MINUTOS,
    }),
    mercadopago: Object.freeze({
      enabled: Boolean(e.MP_ACCESS_TOKEN),
      accessToken: e.MP_ACCESS_TOKEN,
      webhookSecret: e.MP_WEBHOOK_SECRET,
      testMode: Boolean(e.MP_ACCESS_TOKEN?.startsWith('TEST-')),
      statementDescriptor: e.MP_STATEMENT_DESCRIPTOR,
      notificationUrl: `${publicUrl}/api/webhooks/mercadopago`,
    }),
  });
}
