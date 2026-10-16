// Ejecuta una vez la tarea de expiración. Pensado para programadores externos:
//   npm run job:expire
// (Render Cron Job, Heroku Scheduler, cron de Linux, Programador de tareas de Windows...)
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { deactivateExpiredUsers } from './expireUsers.js';
import { createLogger } from '../utils/logger.js';

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const logger = createLogger({ level: config.logLevel, json: config.isProduction });

try {
  await connectDB(config.mongodbUri, logger);
  const resultado = await deactivateExpiredUsers({ purgeAfterDays: config.cron.purgeAfterDays });
  logger.info('Usuarios expirados procesados', resultado);
  await disconnectDB();
  process.exit(0);
} catch (err) {
  logger.error('Falló la tarea de expiración', { err });
  await disconnectDB().catch(() => {});
  process.exit(1);
}
