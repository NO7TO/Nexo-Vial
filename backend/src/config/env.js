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
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/sacsevi'),

  // Secreto maestro: de él se derivan las claves de sesión, de streaming y de la cookie OAuth.
  JWT_SECRET: optionalString,

  FRONTEND_URL: z.url().default('http://localhost:5173'),
  CORS_ORIGINS: csv,
  PUBLIC_API_URL: optionalUrl,
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  SESSION_COOKIE_NAME: z.string().default('sacsevi_sesion'),
  SESSION_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_SECURE: optionalString,
  COOKIE_DOMAIN: optionalString,
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  ACCESS_DAYS: z.coerce.number().int().positive().default(90),
  PRIVACY_POLICY_VERSION: z.string().default('2026-10'),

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
  });
}
