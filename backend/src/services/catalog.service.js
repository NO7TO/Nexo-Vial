import { Video } from '../models/index.js';
import { readCatalog } from '../scripts/lib/media.js';

/** Carga o actualiza en la base los videos de media/catalog.json (upsert por slug). */
export async function syncCatalog({ prune = false } = {}) {
  const catalog = await readCatalog();
  if (catalog.length === 0) {
    throw new Error('media/catalog.json está vacío. Ejecutá `npm run media:samples` o `npm run media:add`.');
  }

  for (const item of catalog) {
    const { slug, ...rest } = item;
    await Video.findOneAndUpdate({ slug }, { $set: { slug, ...rest } }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
  }

  let despublicados = 0;
  if (prune) {
    const slugs = catalog.map((v) => v.slug);
    ({ modifiedCount: despublicados } = await Video.updateMany({ slug: { $nin: slugs }, publicado: true }, { $set: { publicado: false } }));
  }
  return { cargados: catalog.length, despublicados };
}

/**
 * SEED_ON_START: si la base todavía no tiene videos, carga el catálogo al iniciar la API.
 * Útil en plataformas donde no hay acceso a una terminal para correr `npm run seed`.
 */
export async function seedCatalogIfEmpty(logger) {
  if ((await Video.countDocuments({})) > 0) return null;
  const resultado = await syncCatalog();
  logger?.info('Base sin videos: se cargó el catálogo de media/catalog.json', resultado);
  return resultado;
}
