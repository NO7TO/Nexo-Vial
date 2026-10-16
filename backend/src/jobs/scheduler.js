import cron from 'node-cron';
import { deactivateExpiredUsers } from './expireUsers.js';

/**
 * Programa la tarea nocturna dentro del proceso de la API (por defecto 03:00, America/Montevideo).
 *
 * Con varias instancias, dejá ENABLE_CRON=true en una sola (o en ninguna) y, si preferís,
 * ejecutá `npm run job:expire` desde el programador de la plataforma (Render Cron Job,
 * Heroku Scheduler, cron del servidor). La tarea es idempotente, así que no hay riesgo
 * si llegara a correr dos veces.
 */
export function startExpirationScheduler({ config, logger, job = deactivateExpiredUsers, runOnStart = false }) {
  if (!config.cron.enabled) {
    logger.info('Tarea nocturna deshabilitada en esta instancia (ENABLE_CRON=false).');
    return null;
  }
  if (!cron.validate(config.cron.schedule)) {
    throw new Error(`CRON_EXPIRE_SCHEDULE no es una expresión cron válida: "${config.cron.schedule}"`);
  }

  const task = cron.schedule(
    config.cron.schedule,
    async () => {
      const resultado = await job({ purgeAfterDays: config.cron.purgeAfterDays });
      logger.info('Tarea nocturna completada', resultado);
      return resultado;
    },
    { name: 'desactivar-usuarios-expirados', timezone: config.cron.timezone, noOverlap: true },
  );
  task.on('execution:failed', (ctx) => logger.error('Falló la tarea nocturna', { err: ctx.execution?.error }));

  // Al arrancar se ejecuta una vez: si la instancia estaba apagada a la hora programada
  // (por ejemplo, el plan gratuito de Render se duerme), no queda ningún vencido sin procesar.
  if (runOnStart) {
    Promise.resolve()
      .then(() => job({ purgeAfterDays: config.cron.purgeAfterDays }))
      .then((resultado) => logger.info('Tarea de expiración al iniciar', resultado))
      .catch((err) => logger.error('Falló la tarea de expiración al iniciar', { err }));
  }

  logger.info(
    `Tarea nocturna programada: "${config.cron.schedule}" (${config.cron.timezone}). Próxima: ${task.getNextRun()?.toISOString() ?? 'n/d'}`,
  );
  return task;
}
