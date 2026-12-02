import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import { inject } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { Acceso, Curso, User, Modulo, Progreso } from '../src/models/index.js';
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

export const SLUG_PRUEBA = 'curso-de-prueba';

/** Curso publicado que usan por defecto los módulos y accesos de los tests (se crea la primera vez). */
export async function cursoDePrueba() {
  return (
    (await Curso.findOne({ slug: SLUG_PRUEBA })) ??
    Curso.create({ slug: SLUG_PRUEBA, titulo: 'Curso de prueba', precio: 2490, moneda: 'UYU', dias_acceso: 90, publicado: true, orden: 1 })
  );
}

/** Otro curso (por defecto publicado, con precio). */
export function createCurso(data = {}) {
  seq += 1;
  return Curso.create({
    slug: `curso-${seq}`,
    titulo: `Curso ${seq}`,
    precio: 1500,
    moneda: 'UYU',
    dias_acceso: 30,
    publicado: true,
    orden: seq + 1,
    ...data,
  });
}

/** Pregunta de opción múltiple con `n` opciones; `correcta` es el índice de la opción correcta. */
export function pregunta(enunciado, correcta = 0, n = 3) {
  return {
    enunciado,
    opciones: Array.from({ length: n }, (_, i) => ({ texto: `${enunciado} · opción ${i + 1}`, correcta: i === correcta })),
    explicacion: `Explicación: ${enunciado}`,
  };
}

/** Módulo publicado con un video local de prueba y dos preguntas (en el curso de prueba si no se indica otro). */
export async function createModulo(data = {}) {
  seq += 1;
  const curso = data.curso ?? (await cursoDePrueba())._id;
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
    curso,
  });
}

export const respuestasCorrectas = (modulo) =>
  modulo.preguntas.map((p) => ({ pregunta: String(p._id), opcion: String(p.opciones.find((o) => o.correcta)._id) }));

export const respuestasIncorrectas = (modulo) =>
  modulo.preguntas.map((p) => ({ pregunta: String(p._id), opcion: String(p.opciones.find((o) => !o.correcta)._id) }));

/**
 * Usuario creado directamente en la base (más rápido que registrarse). Con `acceso` (por defecto)
 * tiene `dias` de acceso al curso indicado o al curso de prueba.
 */
export async function createUser({ rol = 'alumno', acceso = true, dias = 90, curso = null, ...data } = {}) {
  seq += 1;
  const user = await User.create({
    nombre: `Persona ${seq}`,
    email: `persona${seq}@example.com`,
    rol,
    proveedores: ['local'],
    // Como las cuentas reales: al registrarse (o entrar con Google) se acepta la política.
    privacidad: { version: 'test', aceptada_en: new Date() },
    ...data,
  });
  if (acceso) await darAcceso(user, { curso, dias });
  return user;
}

/** Acceso de `user` a un curso (el de prueba si no se indica) que vence en `dias` días (negativo: ya venció). */
export async function darAcceso(user, { curso = null, dias = 90, origen = 'manual' } = {}) {
  const cursoId = curso?._id ?? curso ?? (await cursoDePrueba())._id;
  return Acceso.findOneAndUpdate(
    { usuario: user._id ?? user, curso: cursoId },
    { $set: { fecha_expiracion: addDays(new Date(), dias), origen } },
    { upsert: true, returnDocument: 'after' },
  );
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

/** Deja vencidos todos los accesos del usuario (hace `daysAgo` días); con activo=false además desactiva la cuenta. */
export async function expireUser(userId, { daysAgo = 1, activo = true } = {}) {
  await Acceso.updateMany({ usuario: userId }, { $set: { fecha_expiracion: addDays(new Date(), -daysAgo) } });
  await User.updateOne({ _id: userId }, { $set: { activo } });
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
