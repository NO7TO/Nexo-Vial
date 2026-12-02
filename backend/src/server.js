import cron from 'node-cron';
import { loadDotEnv, loadConfig } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { createStorage } from './services/storage/index.js';
import { createRedisStoreFactory } from './middleware/rateLimit.js';
import { startExpirationScheduler } from './jobs/scheduler.js';
import { seedCourseIfEmpty } from './services/catalog.service.js';
import { runMigrations } from './services/migrations.js';
import { createLogger } from './utils/logger.js';

loadDotEnv();
const config = loadConfig();
const logger = createLogger({ level: config.logLevel, json: config.isProduction });

async function main() {
  await connectDB(config.mongodbUri, logger);
  await runMigrations({ config, logger });
  if (config.seedOnStart) await seedCourseIfEmpty({ config, logger });

  const storage = await createStorage(config);
  const redis = config.rateLimit.redisUrl ? await createRedisStoreFactory(config.rateLimit.redisUrl, logger) : null;

  const app = createApp(config, { logger, storage, rateLimitStoreFactory: redis?.storeFactory });
  const server = app.listen(config.port, () => {
    logger.info(`API de Nexo Vial escuchando en el puerto ${config.port} (${config.env})`);
  });
  // Mayor que el keep-alive de los balanceadores habituales (60 s) para evitar 502 intermitentes.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const task = startExpirationScheduler({ config, logger, runOnStart: true });

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    logger.info(`Recibido ${signal}: cerrando la API...`);
    task?.destroy();
    await cron.shutdown?.().catch(() => {});
    server.close(async () => {
      await disconnectDB().catch(() => {});
      await redis?.client.close?.().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error('No se pudo iniciar la API', { err });
  process.exit(1);
});
