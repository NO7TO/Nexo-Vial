import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import { inject } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { User, Video } from '../src/models/index.js';
import { addDays } from '../src/utils/dates.js';

export const FIXTURES_MEDIA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'media');
export const FRONTEND = 'http://localhost:5173';

export async function connectTestDb() {
  const uri = inject('mongoUri');
  const dbName = `sacsevi_test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function disconnectTestDb() {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
}

export async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export function testConfig(overrides = {}) {
  return loadConfig(
    {
      NODE_ENV: 'test',
      JWT_SECRET: 'secreto-de-pruebas-con-mas-de-32-caracteres-123456',
      BCRYPT_ROUNDS: '4',
      MEDIA_DIR: FIXTURES_MEDIA,
      ENABLE_CRON: 'false',
      FRONTEND_URL: FRONTEND,
      LOG_LEVEL: 'silent',
      ...overrides,
    },
    { warn: null },
  );
}

export function makeApp(overrides = {}, deps = {}) {
  const config = testConfig(overrides);
  return { config, app: createApp(config, deps) };
}

export const DEFAULT_USER = { nombre: 'Ana Pérez', email: 'ana@example.com', password: 'secreta123', acepta_privacidad: true };

/** Registra un usuario con un agente supertest (que conserva la cookie de sesión). */
export async function registerAndLogin(app, data = {}) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ ...DEFAULT_USER, ...data });
  if (res.status !== 201) throw new Error(`Registro falló: ${res.status} ${JSON.stringify(res.body)}`);
  const user = await User.findById(res.body.user.id);
  return { agent, user, res };
}

export function createVideo(data = {}) {
  const slug = data.slug ?? `video-${Math.random().toString(36).slice(2, 8)}`;
  return Video.create({
    slug,
    titulo: `Video ${slug}`,
    fuentes: [{ archivo: 'clip.mp4', tipo: 'video/mp4' }],
    miniatura: 'clip.jpg',
    ...data,
  });
}

export async function expireUser(userId, { daysAgo = 1, activo = true } = {}) {
  await User.updateOne({ _id: userId }, { $set: { fecha_expiracion: addDays(new Date(), -daysAgo), activo } });
}

/** Extrae el path + query de una URL absoluta para pedirla con supertest. */
export function pathOf(url) {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
}

export function getCookie(res, name) {
  const cookies = res.headers['set-cookie'] ?? [];
  return cookies.find((c) => c.startsWith(`${name}=`));
}
