import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import { inject } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { User, Modulo, Progreso } from '../src/models/index.js';
import { createTokenService } from '../src/services/token.service.js';
import { addDays } from '../src/utils/dates.js';

export const FIXTURES_MEDIA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'media');
export const FRONTEND = 'http://localhost:5173';

export async function connectTestDb() {
  const uri = inject('mongoUri');
  const dbName = `nexovial_test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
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

let seq = 0;

/** Pregunta de opción múltiple con `n` opciones; `correcta` es el índice de la opción correcta. */
export function pregunta(enunciado, correcta = 0, n = 3) {
  return {
    enunciado,
    opciones: Array.from({ length: n }, (_, i) => ({ texto: `${enunciado} · opción ${i + 1}`, correcta: i === correcta })),
    explicacion: `Explicación: ${enunciado}`,
  };
}

/** Módulo publicado con un video local de prueba y dos preguntas. */
export function createModulo(data = {}) {
  seq += 1;
  return Modulo.create({
    titulo: `Módulo de prueba ${seq}`,
    orden: data.orden ?? seq,
    publicado: true,
    video: {
      proveedor: 'local',
      estado: 'listo',
      duracion_segundos: 20,
      miniatura: 'clip.jpg',
      fuentes: [{ archivo: 'clip.mp4', tipo: 'video/mp4' }],
    },
    preguntas: [pregunta('¿Primera?', 1), pregunta('¿Segunda?', 0)],
    ...data,
  });
}

export const respuestasCorrectas = (modulo) =>
  modulo.preguntas.map((p) => ({ pregunta: String(p._id), opcion: String(p.opciones.find((o) => o.correcta)._id) }));

export const respuestasIncorrectas = (modulo) =>
  modulo.preguntas.map((p) => ({ pregunta: String(p._id), opcion: String(p.opciones.find((o) => !o.correcta)._id) }));

/** Usuario creado directamente en la base (más rápido que registrarse). */
export function createUser({ rol = 'alumno', acceso = true, dias = 90, ...data } = {}) {
  seq += 1;
  return User.create({
    nombre: `Persona ${seq}`,
    email: `persona${seq}@example.com`,
    rol,
    proveedores: ['local'],
    fecha_expiracion: acceso ? addDays(new Date(), dias) : null,
    ...data,
  });
}

/** Agente de supertest con la sesión de `user` ya abierta. */
export function agentAs(app, config, user) {
  const agent = request.agent(app);
  agent.set('Cookie', `${config.session.cookieName}=${createTokenService(config).signSession(user)}`);
  return agent;
}

/** Marca el video de un módulo como visto (evita esperar el tiempo real en los tests). */
export async function marcarVideoVisto(user, modulo) {
  const now = new Date();
  await Progreso.updateOne(
    { usuario: user._id, modulo: modulo._id },
    { $set: { 'video.posicion_max': 20, 'video.duracion': 20, 'video.visto_en': now, 'video.ultima_actualizacion': now } },
    { upsert: true },
  );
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
