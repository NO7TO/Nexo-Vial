// Carga el contenido del curso (src/content/curso.js): módulos en borrador con sus preguntas.
//   npm run curso:importar                  -> crea los módulos que falten (por slug); no toca los existentes
//   npm run curso:importar -- --actualizar  -> además actualiza títulos y preguntas de los existentes
//                                              (conserva su video, su publicación y el avance de los alumnos)
import { parseArgs } from 'node:util';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { createLogger } from '../utils/logger.js';
import { importCourseContent } from '../services/catalog.service.js';

const { values: flags } = parseArgs({ options: { actualizar: { type: 'boolean' } } });

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const logger = createLogger({ level: config.logLevel === 'silent' ? 'silent' : 'info' });

try {
  await connectDB(config.mongodbUri, logger);
  const r = await importCourseContent({ actualizar: Boolean(flags.actualizar) });
  logger.info(`Contenido del curso: ${r.creados} módulos creados, ${r.actualizados} actualizados, ${r.sin_cambios} sin cambios.`);
  if (r.creados) logger.info('Los módulos nuevos quedaron en borrador: subí cada video desde el panel y publicalos.');
} catch (err) {
  logger.error('No se pudo importar el contenido del curso', { error: err.message });
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
