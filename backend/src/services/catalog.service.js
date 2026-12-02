import mongoose from 'mongoose';
import { Modulo } from '../models/index.js';
import { readCatalog } from '../scripts/lib/media.js';
import { CURSO } from '../content/curso.js';
import { ensureDefaultCourse } from './cursos.service.js';

/**
 * Carga o actualiza en la base los módulos de ejemplo de media/catalog.json (upsert por slug),
 * con videos locales generados por `npm run media:samples`. Solo para desarrollo y pruebas.
 */
export async function syncCatalog({ prune = false, curso } = {}) {
  const catalog = await readCatalog();
  if (catalog.length === 0) {
    throw new Error('media/catalog.json está vacío. Ejecutá `npm run media:samples` o `npm run media:add`.');
  }

  for (const item of catalog) {
    const { slug, ...rest } = item;
    const existente = await Modulo.findOne({ slug });
    if (existente) {
      existente.set(rest);
      if (!existente.curso && curso) existente.curso = curso._id;
      await existente.save();
    } else {
      await Modulo.create({ slug, ...rest, curso: curso?._id ?? null });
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
 * Preguntas nuevas conservando los ids de las que no cambiaron de enunciado (y de sus opciones
 * por texto): los intentos guardados de los alumnos referencian esos ids.
 */
function conservarIds(existentes = [], nuevas = []) {
  const porEnunciado = new Map(existentes.map((p) => [p.enunciado.trim(), p]));
  return nuevas.map((p) => {
    const previa = porEnunciado.get(p.enunciado.trim());
    const opcionesPrevias = new Map((previa?.opciones ?? []).map((o) => [o.texto.trim(), o._id]));
    return {
      _id: previa?._id ?? new mongoose.Types.ObjectId(),
      enunciado: p.enunciado,
      explicacion: p.explicacion ?? '',
      opciones: p.opciones.map((o) => ({
        _id: opcionesPrevias.get(o.texto.trim()) ?? new mongoose.Types.ObjectId(),
        texto: o.texto,
        correcta: o.correcta,
      })),
    };
  });
}

/**
 * Carga el contenido del curso (src/content/curso.js) en `curso`: crea en borrador los módulos
 * que falten, después de los que ya tiene. Con `actualizar`, también actualiza textos y preguntas
 * de los existentes, sin tocar su video, su publicación ni su curso.
 */
export async function importCourseContent({ curso, actualizar = false, contenido = CURSO } = {}) {
  if (!curso) throw new Error('importCourseContent necesita el curso donde cargar los módulos.');
  const ultimo = await Modulo.findOne({ curso: curso._id }, { orden: 1 }).sort({ orden: -1 }).lean();
  let orden = ultimo?.orden ?? 0;
  const resultado = { creados: 0, actualizados: 0, sin_cambios: 0 };

  for (const item of contenido) {
    const datos = {
      titulo: item.titulo,
      descripcion: item.descripcion ?? '',
      seccion: item.seccion ?? '',
      minimo_aprobacion: item.minimo_aprobacion ?? 100,
    };
    const existente = await Modulo.findOne({ slug: item.slug });
    if (!existente) {
      orden += 1;
      await Modulo.create({
        slug: item.slug,
        ...datos,
        curso: curso._id,
        orden,
        preguntas: conservarIds([], item.preguntas),
        publicado: false,
      });
      resultado.creados += 1;
    } else if (actualizar) {
      existente.set(datos);
      existente.preguntas = conservarIds(existente.preguntas, item.preguntas);
      await existente.save();
      resultado.actualizados += 1;
    } else {
      resultado.sin_cambios += 1;
    }
  }
  return resultado;
}

/**
 * SEED_ON_START: si la base todavía no tiene módulos, crea el primer curso (si no hay) y le carga
 * el contenido (módulos en borrador con sus preguntas; los videos se suben desde el panel).
 */
export async function seedCourseIfEmpty({ config, logger } = {}) {
  if ((await Modulo.countDocuments({})) > 0) return null;
  const curso = await ensureDefaultCourse(config);
  const resultado = await importCourseContent({ curso });
  logger?.info(`Base sin módulos: se cargó el contenido en el curso «${curso.titulo}» (módulos en borrador, sin video)`, resultado);
  return resultado;
}
