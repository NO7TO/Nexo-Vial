import { Modulo } from '../models/index.js';
import { readCatalog } from '../scripts/lib/media.js';

/**
 * Carga o actualiza en la base los módulos de media/catalog.json (upsert por slug).
 * Son los módulos de ejemplo con videos locales; los reales se crean desde el panel.
 */
export async function syncCatalog({ prune = false } = {}) {
  const catalog = await readCatalog();
  if (catalog.length === 0) {
    throw new Error('media/catalog.json está vacío. Ejecutá `npm run media:samples` o `npm run media:add`.');
  }

  for (const item of catalog) {
    const { slug, ...rest } = item;
    const existente = await Modulo.findOne({ slug });
    if (existente) {
      existente.set(rest);
      await existente.save();
    } else {
      await Modulo.create({ slug, ...rest });
    }
  }

  let despublicados = 0;
  if (prune) {
    const slugs = catalog.map((v) => v.slug);
    ({ modifiedCount: despublicados } = await Modulo.updateMany(
      { slug: { $type: 'string', $nin: slugs }, publicado: true },
      { $set: { publicado: false } },
    ));
  }
  return { cargados: catalog.length, despublicados };
}

/**
 * SEED_ON_START: si la base todavía no tiene módulos, carga los de ejemplo al iniciar la API.
 * Útil para probar la plataforma en plataformas sin acceso a una terminal.
 */
export async function seedCatalogIfEmpty(logger) {
  if ((await Modulo.countDocuments({})) > 0) return null;
  const resultado = await syncCatalog();
  logger?.info('Base sin módulos: se cargaron los módulos de ejemplo de media/catalog.json', resultado);
  return resultado;
}
