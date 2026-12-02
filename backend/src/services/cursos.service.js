// Cursos: el curso por defecto (para datos de la versión de un solo curso), accesos por curso
// y lo que se muestra de cada curso en el sitio.
import mongoose from 'mongoose';
import { Acceso, Ajustes, AJUSTES_ID, Curso, Modulo, sePuedeComprar } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { addDays, DAY_MS } from '../utils/dates.js';

export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

// Direcciones de la API que no pueden usarse como slug (/api/cursos/mios).
const RESERVADOS = new Set(['mios']);

/** Slug libre a partir de un título: «curso», «curso-2», «curso-3»… */
export async function slugLibre(titulo, { excepto = null } = {}) {
  const base = slugify(titulo) || 'curso';
  for (let n = 1; n < 1000; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (RESERVADOS.has(slug)) continue;
    const existente = await Curso.findOne({ slug }, { _id: 1 }).lean();
    if (!existente || (excepto && String(existente._id) === String(excepto))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * El primer curso (por orden). Si no hay ninguno, lo crea con los datos de la versión anterior
 * (Ajustes del panel o variables CURSO_*): así los módulos, pagos y accesos existentes tienen curso.
 */
export async function ensureDefaultCourse(config, { publicado = true } = {}) {
  const primero = await Curso.findOne({}).sort({ orden: 1, creado_en: 1 });
  if (primero) return primero;
  const ajustes = await Ajustes.findById(AJUSTES_ID).lean();
  const titulo = ajustes?.titulo ?? config.curso.titulo;
  // Dirección fija (sin «-2», «-3»…): si dos instancias de la API lo crean a la vez, chocan en el
  // índice único y la segunda usa el que creó la primera.
  const base = slugify(titulo) || 'curso';
  try {
    return await Curso.create({
      slug: RESERVADOS.has(base) ? `curso-${base}` : base,
      titulo,
      descripcion: '',
      precio: ajustes?.precio ?? config.curso.precio,
      moneda: ajustes?.moneda ?? config.curso.moneda,
      dias_acceso: ajustes?.dias_acceso ?? config.curso.diasAcceso,
      publicado,
      orden: 1,
    });
  } catch (err) {
    // Otra instancia de la API lo creó al mismo tiempo (misma dirección): se usa ese.
    if (err?.code !== 11000) throw err;
    return Curso.findOne({}).sort({ orden: 1, creado_en: 1 });
  }
}

/** Busca un curso por id o slug; 404 si no existe. */
export async function findCurso(idOSlug) {
  const filtro = mongoose.isObjectIdOrHexString(idOSlug) ? { _id: idOSlug } : { slug: String(idOSlug).toLowerCase() };
  const curso = await Curso.findOne(filtro);
  if (!curso) throw new HttpError(404, 'No encontramos ese curso.', { code: 'curso_no_encontrado' });
  return curso;
}

export function serializeCurso(c, extra = {}) {
  return {
    id: String(c._id),
    slug: c.slug,
    titulo: c.titulo,
    descripcion: c.descripcion ?? '',
    gratis: Boolean(c.gratis),
    precio: c.precio ?? 0,
    moneda: c.moneda ?? 'UYU',
    dias_acceso: c.dias_acceso ?? 90,
    publicado: Boolean(c.publicado),
    orden: c.orden,
    ...extra,
  };
}

/** Cantidad de módulos publicados y duración total por curso (para el catálogo). */
export async function resumenModulosPorCurso(cursoIds, { soloPublicados = true } = {}) {
  const filtro = { curso: { $in: cursoIds } };
  if (soloPublicados) filtro.publicado = true;
  const modulos = await Modulo.find(filtro, { curso: 1, 'video.duracion_segundos': 1 }).lean();
  const porCurso = new Map();
  for (const m of modulos) {
    const k = String(m.curso);
    const r = porCurso.get(k) ?? { modulos: 0, duracion_segundos: 0 };
    r.modulos += 1;
    r.duracion_segundos += m.video?.duracion_segundos ?? 0;
    porCurso.set(k, r);
  }
  return porCurso;
}

export const pagosHabilitados = (config, curso) => config.mercadopago.enabled && sePuedeComprar(curso);

/** Accesos de un usuario, por id de curso. */
export async function accesosDe(usuarioId) {
  const accesos = await Acceso.find({ usuario: usuarioId }).lean();
  return new Map(accesos.map((a) => [String(a.curso), a]));
}

/** Suma días de acceso a un curso desde el vencimiento actual (o desde hoy, si ya venció). */
export async function sumarDias({ usuario, curso, dias, origen = 'manual', now = new Date() }, reintento = false) {
  const actual = await Acceso.findOne({ usuario, curso });
  const desde = actual?.fecha_expiracion && actual.fecha_expiracion > now ? actual.fecha_expiracion : now;
  const fecha_expiracion = addDays(desde, dias);
  if (actual) {
    actual.fecha_expiracion = fecha_expiracion;
    if (origen === 'pago') actual.origen = 'pago';
    await actual.save();
    return actual;
  }
  try {
    return await Acceso.create({ usuario, curso, fecha_expiracion, origen });
  } catch (err) {
    // Se creó a la vez desde otro pedido (índice único usuario + curso): se suman sobre ese.
    if (err?.code !== 11000 || reintento) throw err;
    return sumarDias({ usuario, curso, dias, origen, now }, true);
  }
}

/** Descuenta días (reembolso): nunca deja el vencimiento antes de hoy. */
export async function restarDias({ usuario, curso, dias, now = new Date() }) {
  const actual = await Acceso.findOne({ usuario, curso });
  if (!actual) return null;
  actual.fecha_expiracion = new Date(Math.max(now.getTime(), actual.fecha_expiracion.getTime() - dias * DAY_MS));
  await actual.save();
  return actual;
}

/** Quita el acceso de inmediato (lo deja vencido hace una hora; el avance se conserva). */
export async function quitarAcceso({ usuario, curso, now = new Date() }) {
  return Acceso.findOneAndUpdate(
    { usuario, curso },
    { $set: { fecha_expiracion: new Date(now.getTime() - DAY_MS / 24) } },
    { returnDocument: 'after' },
  );
}
