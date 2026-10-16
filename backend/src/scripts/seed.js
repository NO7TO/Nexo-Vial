// Carga (o actualiza) el catálogo de media/catalog.json en la base de datos.
//   npm run seed              -> upsert de todos los videos por slug
//   npm run seed -- --prune   -> además despublica los videos que ya no están en el catálogo
//   npm run seed -- --demo    -> crea usuarios de prueba (solo fuera de producción)
import { parseArgs } from 'node:util';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User, Video, Permission } from '../models/index.js';
import { createLogger } from '../utils/logger.js';
import { addDays } from '../utils/dates.js';
import { syncCatalog } from '../services/catalog.service.js';
import bcrypt from 'bcryptjs';

const { values: flags } = parseArgs({ options: { prune: { type: 'boolean' }, demo: { type: 'boolean' } } });

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const logger = createLogger({ level: config.logLevel === 'silent' ? 'silent' : 'info' });

const DEMO_PASSWORD = 'Demo12345!';

async function seedVideos() {
  const { cargados, despublicados } = await syncCatalog({ prune: flags.prune });
  logger.info(`Catálogo cargado: ${cargados} videos`);
  if (flags.prune) logger.info(`Videos despublicados por no estar en el catálogo: ${despublicados}`);
}

async function upsertDemoUser({ email, nombre, fecha_expiracion, activo = true }) {
  const password_hash = await bcrypt.hash(DEMO_PASSWORD, config.bcryptRounds);
  await User.updateOne(
    { email },
    {
      $set: {
        nombre,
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
  const demo = await upsertDemoUser({
    email: 'demo@sacsevi.local',
    nombre: 'Usuario Demo',
    fecha_expiracion: addDays(now, config.accessDays),
  });
  await upsertDemoUser({ email: 'vence@sacsevi.local', nombre: 'Acceso por vencer', fecha_expiracion: addDays(now, 5) });
  await upsertDemoUser({ email: 'expirado@sacsevi.local', nombre: 'Acceso vencido', fecha_expiracion: addDays(now, -10), activo: false });

  // El usuario demo además tiene permiso para los videos restringidos.
  const restringidos = await Video.find({ acceso: 'restringido' }).select('_id').lean();
  for (const v of restringidos) {
    await Permission.updateOne({ usuario: demo._id, video: v._id }, { $set: { nota: 'Permiso de demostración' } }, { upsert: true });
  }

  logger.info(`Usuarios de prueba (contraseña: ${DEMO_PASSWORD}):`);
  logger.info('  demo@sacsevi.local      -> acceso vigente (90 días) + videos restringidos');
  logger.info('  vence@sacsevi.local     -> acceso que vence en 5 días');
  logger.info('  expirado@sacsevi.local  -> acceso vencido');
}

try {
  await connectDB(config.mongodbUri, logger);
  await seedVideos();
  if (flags.demo) await seedDemoUsers();
  await disconnectDB();
} catch (err) {
  logger.error(err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
