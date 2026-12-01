// Carga (o actualiza) los módulos de ejemplo de media/catalog.json en la base de datos.
//   npm run seed              -> upsert de los módulos de ejemplo por slug
//   npm run seed -- --prune   -> además despublica los módulos de ejemplo que ya no están en el catálogo
//   npm run seed -- --demo    -> crea usuarios de prueba de cada rol (solo fuera de producción)
import { parseArgs } from 'node:util';
import bcrypt from 'bcryptjs';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User, Modulo, Progreso } from '../models/index.js';
import { createLogger } from '../utils/logger.js';
import { addDays } from '../utils/dates.js';
import { syncCatalog } from '../services/catalog.service.js';
import { runMigrations } from '../services/migrations.js';

const { values: flags } = parseArgs({ options: { prune: { type: 'boolean' }, demo: { type: 'boolean' } } });

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const logger = createLogger({ level: config.logLevel === 'silent' ? 'silent' : 'info' });

const DEMO_PASSWORD = 'Demo12345!';

async function seedModules() {
  const { cargados, despublicados } = await syncCatalog({ prune: flags.prune });
  logger.info(`Módulos de ejemplo cargados: ${cargados}`);
  if (flags.prune) logger.info(`Módulos despublicados por no estar en el catálogo: ${despublicados}`);
}

async function upsertDemoUser({ email, nombre, rol = 'alumno', fecha_expiracion = null, activo = true }) {
  const password_hash = await bcrypt.hash(DEMO_PASSWORD, config.bcryptRounds);
  await User.updateOne(
    { email },
    {
      $set: {
        nombre,
        rol,
        password_hash,
        proveedores: ['local'],
        fecha_expiracion,
        activo,
        fecha_desactivacion: activo ? null : new Date(),
        privacidad: { version: config.privacyPolicyVersion, aceptada_en: new Date() },
      },
    },
    { upsert: true },
  );
  return User.findOne({ email });
}

async function seedDemoUsers() {
  if (config.isProduction) throw new Error('--demo no está permitido con NODE_ENV=production.');
  const now = new Date();
  const alumno = await upsertDemoUser({
    email: 'alumno@nexovial.local',
    nombre: 'Lucía Fernández',
    fecha_expiracion: addDays(now, config.accessDays),
  });
  await upsertDemoUser({ email: 'nuevo@nexovial.local', nombre: 'Martín Suárez' });
  await upsertDemoUser({ email: 'vence@nexovial.local', nombre: 'Acceso por vencer', fecha_expiracion: addDays(now, 5) });
  await upsertDemoUser({ email: 'expirado@nexovial.local', nombre: 'Acceso vencido', fecha_expiracion: addDays(now, -10), activo: false });
  await upsertDemoUser({ email: 'instructor@nexovial.local', nombre: 'Instructor Demo', rol: 'instructor' });
  await upsertDemoUser({ email: 'admin@nexovial.local', nombre: 'Admin Demo', rol: 'admin' });

  // La alumna demo ya aprobó el primer módulo y vio el video del segundo.
  const [primero, segundo] = await Modulo.find({ publicado: true }).sort({ orden: 1 }).limit(2).lean();
  if (primero) {
    await Progreso.updateOne(
      { usuario: alumno._id, modulo: primero._id },
      {
        $set: {
          video: {
            posicion_max: primero.video.duracion_segundos,
            duracion: primero.video.duracion_segundos,
            visto_en: now,
            ultima_actualizacion: now,
          },
          aprobado_en: now,
          intentos: [{ fecha: now, aciertos: primero.preguntas.length, total: primero.preguntas.length, porcentaje: 100, aprobado: true }],
        },
      },
      { upsert: true },
    );
  }
  if (segundo) {
    await Progreso.updateOne(
      { usuario: alumno._id, modulo: segundo._id },
      {
        $set: {
          video: {
            posicion_max: segundo.video.duracion_segundos,
            duracion: segundo.video.duracion_segundos,
            visto_en: now,
            ultima_actualizacion: now,
          },
        },
      },
      { upsert: true },
    );
  }

  logger.info(`Usuarios de prueba (contraseña: ${DEMO_PASSWORD}):`);
  logger.info('  alumno@nexovial.local      -> alumna con acceso vigente, módulo 1 aprobado');
  logger.info('  nuevo@nexovial.local       -> alumno registrado que todavía no compró el curso');
  logger.info('  vence@nexovial.local       -> acceso que vence en 5 días');
  logger.info('  expirado@nexovial.local    -> acceso vencido');
  logger.info('  instructor@nexovial.local  -> instructor (panel de módulos y alumnos)');
  logger.info('  admin@nexovial.local       -> administrador (además usuarios, pagos y ajustes)');
}

try {
  await connectDB(config.mongodbUri, logger);
  await runMigrations(logger);
  await seedModules();
  if (flags.demo) await seedDemoUsers();
  await disconnectDB();
} catch (err) {
  logger.error(err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
