import { Ajustes, AJUSTES_ID } from '../models/index.js';

const pick = (doc) => ({ titulo: doc.titulo, precio: doc.precio, moneda: doc.moneda, dias_acceso: doc.dias_acceso });

/** Valores iniciales tomados de las variables de entorno (CURSO_*, ACCESS_DAYS). */
export function defaultSettings(config) {
  return { titulo: config.curso.titulo, precio: config.curso.precio, moneda: config.curso.moneda, dias_acceso: config.curso.diasAcceso };
}

/** Ajustes vigentes del curso: los del panel de admin o, si nunca se guardaron, los de entorno. */
export async function getSettings(config) {
  const doc = await Ajustes.findById(AJUSTES_ID).lean();
  return doc ? pick(doc) : defaultSettings(config);
}

export async function updateSettings(config, patch) {
  const next = { ...(await getSettings(config)), ...patch };
  const doc = await Ajustes.findByIdAndUpdate(
    AJUSTES_ID,
    { $set: next },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true, returnDocument: 'after' },
  ).lean();
  return pick(doc);
}
