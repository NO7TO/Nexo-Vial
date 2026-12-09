import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Acceso,
  Cupo,
  Curso,
  Modulo,
  Progreso,
  Pago,
  User,
  Vinculo,
  ROLES,
  STAFF_ROLES,
  faltantesParaPublicar,
  videoListo,
} from '../models/index.js';
import { cuposPorCurso } from '../services/instructor.service.js';
import { eliminarCuentas } from '../services/cuentas.service.js';
import { requireRole } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { addDays } from '../utils/dates.js';
import { checkCourseAccess } from '../services/access.service.js';
import { accesosDe, findCurso, quitarAcceso, serializeCurso, slugLibre, sumarDias } from '../services/cursos.service.js';
import { bunnyStatusToEstado } from '../services/bunny.service.js';
import { ordenarVideos, proponerAsignacion } from '../services/bunny-match.js';
import { serializePago } from '../services/payment.service.js';
import { buildCourseState, moduleThumbnail, serializeProgress } from '../services/course.service.js';
import { resolveBaseUrl } from './course.routes.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Identificador inválido.');

const opcionInput = z.object({
  id: objectId.optional(),
  texto: z.string().trim().min(1, 'Escribí el texto de la opción.').max(300, 'La opción es demasiado larga.'),
  correcta: z.boolean().default(false),
});

const preguntaInput = z.object({
  id: objectId.optional(),
  enunciado: z.string().trim().min(3, 'Escribí la pregunta.').max(500, 'La pregunta es demasiado larga.'),
  opciones: z
    .array(opcionInput)
    .min(2, 'Cada pregunta necesita al menos 2 opciones.')
    .max(6, 'Cada pregunta puede tener hasta 6 opciones.')
    .refine((ops) => ops.filter((o) => o.correcta).length === 1, 'Marcá exactamente una opción correcta en cada pregunta.'),
  explicacion: z.string().trim().max(1000, 'La explicación es demasiado larga.').optional().default(''),
});

const titulo = z.string().trim().min(3, 'El título necesita al menos 3 caracteres.').max(140, 'El título es demasiado largo.');

const moduloCreate = z.object({
  curso: objectId,
  titulo,
  descripcion: z.string().trim().max(2000).optional().default(''),
  seccion: z.string().trim().max(80).optional().default(''),
});

const moduloPatch = z.object({
  titulo: titulo.optional(),
  descripcion: z.string().trim().max(2000).optional(),
  seccion: z.string().trim().max(80).optional(),
  minimo_aprobacion: z.coerce.number().int().min(1).max(100).optional(),
  preguntas: z.array(preguntaInput).max(50, 'Máximo 50 preguntas por módulo.').optional(),
  publicado: z.boolean().optional(),
  // Mover el módulo a otro curso (queda al final de ese curso).
  curso: objectId.optional(),
});

const ordenSchema = z.object({ curso: objectId, ids: z.array(objectId).min(1).max(500) });
const ordenCursosSchema = z.object({ ids: z.array(objectId).min(1).max(200) });
const publicarListosSchema = z.object({ curso: objectId.optional() });
const bunnyId = z
  .string()
  .trim()
  .regex(/^[a-f0-9-]{36}$/i, 'Identificador de video de Bunny inválido.');
const asignarVideoSchema = z.object({ bunny_id: bunnyId });
const asignacionSchema = z.object({
  curso: objectId,
  asignaciones: z
    .array(
      z.discriminatedUnion('accion', [
        z.object({ accion: z.literal('asignar'), bunny_id: bunnyId, modulo_id: objectId }),
        z.object({ accion: z.literal('crear'), bunny_id: bunnyId, titulo }),
        z.object({ accion: z.literal('ninguna'), bunny_id: bunnyId }),
      ]),
    )
    .min(1)
    .max(2000),
});

const usuarioPatch = z.object({
  rol: z.enum(ROLES).optional(),
  activo: z.boolean().optional(),
  acceso: z
    .discriminatedUnion('accion', [
      z.object({ accion: z.literal('extender'), curso: objectId, dias: z.coerce.number().int().min(1).max(3650) }),
      z.object({ accion: z.literal('quitar'), curso: objectId }),
    ])
    .optional(),
});

const restablecerSchema = z.object({ enviar: z.boolean().optional().default(false) });

const cuposSchema = z.object({
  curso: z.string().regex(/^[a-f0-9]{24}$/i, { error: 'Elegí un curso.' }),
  accion: z.enum(['agregar', 'quitar']),
  cantidad: z.coerce
    .number()
    .int({ error: 'Ingresá una cantidad entera.' })
    .min(1, { error: 'La cantidad tiene que ser al menos 1.' })
    .max(500, { error: 'Como máximo 500 por vez.' }),
});

const cursoCampos = {
  titulo,
  descripcion: z.string().trim().max(2000, 'La descripción es demasiado larga.'),
  gratis: z.boolean(),
  precio: z.coerce.number().min(0, 'El precio no puede ser negativo.').max(100_000_000),
  moneda: z.enum(['UYU', 'USD']),
  dias_acceso: z.coerce.number().int().min(1, 'Mínimo 1 día.').max(3650, 'Máximo 3650 días.'),
  publicado: z.boolean(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'La dirección necesita al menos 3 caracteres.')
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Usá solo letras sin tildes, números y guiones.'),
};
const cursoCreate = z.object({
  titulo,
  descripcion: cursoCampos.descripcion.optional().default(''),
  gratis: cursoCampos.gratis.optional().default(false),
  precio: cursoCampos.precio.optional().default(0),
  moneda: cursoCampos.moneda.optional().default('UYU'),
  dias_acceso: cursoCampos.dias_acceso.optional().default(90),
});
const cursoPatch = z.object(Object.fromEntries(Object.entries(cursoCampos).map(([k, v]) => [k, v.optional()])));

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = () => new HttpError(404, 'No encontramos ese módulo.', { code: 'modulo_no_encontrado' });

export function serializeModuloPanel(m, ctx) {
  return {
    id: String(m._id),
    orden: m.orden,
    titulo: m.titulo,
    descripcion: m.descripcion,
    seccion: m.seccion,
    publicado: m.publicado,
    minimo_aprobacion: m.minimo_aprobacion,
    video: {
      proveedor: m.video?.proveedor ?? 'ninguno',
      bunny_id: m.video?.bunny_id ?? null,
      estado: m.video?.estado ?? 'sin_video',
      duracion_segundos: m.video?.duracion_segundos ?? 0,
      miniatura_url: moduleThumbnail(m, ctx),
      listo: videoListo(m),
    },
    preguntas: (m.preguntas ?? []).map((p) => ({
      id: String(p._id),
      enunciado: p.enunciado,
      explicacion: p.explicacion ?? '',
      opciones: p.opciones.map((o) => ({ id: String(o._id), texto: o.texto, correcta: Boolean(o.correcta) })),
    })),
    faltantes: faltantesParaPublicar(m),
    curso: m.curso ? String(m.curso) : null,
    actualizado_en: m.actualizado_en,
  };
}

function serializeUsuario(u, extra = {}) {
  return {
    id: String(u._id),
    nombre: u.nombre,
    email: u.email,
    rol: u.rol,
    activo: u.activo,
    proveedores: u.proveedores,
    ultimo_login: u.ultimo_login,
    creado_en: u.creado_en,
    ...extra,
  };
}

/** Convierte las preguntas del formulario conservando los ids existentes (los intentos los referencian). */
function toPreguntas(input) {
  return input.map((p) => ({
    _id: p.id ? new mongoose.Types.ObjectId(p.id) : new mongoose.Types.ObjectId(),
    enunciado: p.enunciado,
    explicacion: p.explicacion ?? '',
    opciones: p.opciones.map((o) => ({
      _id: o.id ? new mongoose.Types.ObjectId(o.id) : new mongoose.Types.ObjectId(),
      texto: o.texto,
      correcta: o.correcta,
    })),
  }));
}

/** Deja los módulos de un curso numerados 1, 2, 3… sin huecos. */
async function renumerarModulos(cursoId) {
  const modulos = await Modulo.find({ curso: cursoId }, { _id: 1, orden: 1 }).sort({ orden: 1, creado_en: 1 }).lean();
  await Promise.all(modulos.map((m, i) => (m.orden === i + 1 ? null : Modulo.updateOne({ _id: m._id }, { $set: { orden: i + 1 } }))));
}

async function renumerarCursos() {
  const cursos = await Curso.find({}, { _id: 1, orden: 1 }).sort({ orden: 1, creado_en: 1 }).lean();
  await Promise.all(cursos.map((c, i) => (c.orden === i + 1 ? null : Curso.updateOne({ _id: c._id }, { $set: { orden: i + 1 } }))));
}

const ultimoOrden = async (cursoId) => (await Modulo.findOne({ curso: cursoId }, { orden: 1 }).sort({ orden: -1 }).lean())?.orden ?? 0;

/** Curso elegido en el panel (?curso=id) o, si no se indica, el primero (null si no hay cursos y es opcional). */
async function cursoDelPanel(id, { opcional = false } = {}) {
  if (id) return findCurso(String(id));
  const primero = await Curso.findOne({}).sort({ orden: 1, creado_en: 1 });
  if (!primero && !opcional) throw new HttpError(404, 'Todavía no hay cursos. Creá uno en Panel → Cursos.', { code: 'sin_cursos' });
  return primero;
}

// Pagos con dinero de por medio (aprobados, devueltos o que Mercado Pago todavía puede acreditar):
// se conservan siempre. El resto son compras que se iniciaron y nunca se pagaron (o se rechazaron).
const PAGO_CON_DINERO = {
  $or: [{ estado: { $in: ['aprobado', 'en_proceso', 'reembolsado'] } }, { estado: 'pendiente', payment_id: { $exists: true } }],
};

/** ¿Se puede eliminar el curso? Solo si nunca tuvo módulos, alumnos, cupos ni cobros. */
async function estadoEliminacion(curso) {
  const [modulos, accesos, pagos, conDinero, cupos] = await Promise.all([
    Modulo.countDocuments({ curso: curso._id }),
    Acceso.countDocuments({ curso: curso._id }),
    Pago.countDocuments({ curso: curso._id }),
    Pago.countDocuments({ curso: curso._id, ...PAGO_CON_DINERO }),
    Cupo.countDocuments({ curso: curso._id, estado: { $ne: 'anulado' } }),
  ]);
  const base = { posible: false, pagos_sin_completar: pagos - conDinero };
  if (modulos) {
    return {
      ...base,
      code: 'curso_con_modulos',
      motivo: `Tiene ${modulos === 1 ? '1 módulo' : `${modulos} módulos`}: movelos a otro curso (desde cada módulo) o eliminalos primero.`,
    };
  }
  if (accesos) {
    return {
      ...base,
      code: 'curso_con_alumnos',
      motivo: 'Tiene alumnos (con el acceso vigente o vencido): pasalo a borrador en lugar de eliminarlo.',
    };
  }
  if (conDinero) {
    return {
      ...base,
      code: 'curso_con_pagos',
      motivo: 'Tiene pagos aprobados, devueltos o en proceso: pasalo a borrador en lugar de eliminarlo (los cobros se conservan).',
    };
  }
  if (cupos) {
    return { ...base, code: 'curso_con_cupos', motivo: 'Tiene cupos de instructores: pasalo a borrador en lugar de eliminarlo.' };
  }
  return { ...base, posible: true, code: null, motivo: null };
}

const listaCursos = async () =>
  (await Curso.find({}).sort({ orden: 1, creado_en: 1 }).lean()).map((c) => ({
    id: String(c._id),
    slug: c.slug,
    titulo: c.titulo,
    publicado: c.publicado,
  }));

export function createPanelRouter({ config, storage, bunny, passwords, mailer, instructores, logger }) {
  const router = Router();
  const staff = requireRole(...STAFF_ROLES);
  const admin = requireRole('admin');
  const ctx = (req) => ({ storage, baseUrl: resolveBaseUrl(req, config) });

  router.use(staff);

  // --- Resumen ---
  router.get('/resumen', async (req, res) => {
    const now = new Date();
    const [cursos, cursosPublicados, modulos, publicados, alumnos, accesosVigentes, aprobaciones] = await Promise.all([
      Curso.countDocuments({}),
      Curso.countDocuments({ publicado: true }),
      Modulo.countDocuments({}),
      Modulo.countDocuments({ publicado: true }),
      User.countDocuments({ rol: 'alumno' }),
      Acceso.countDocuments({ fecha_expiracion: { $gt: now } }),
      Progreso.countDocuments({ aprobado_en: { $gte: addDays(now, -30) } }),
    ]);
    const resumen = {
      cursos,
      cursos_publicados: cursosPublicados,
      modulos,
      publicados,
      alumnos,
      accesos_vigentes: accesosVigentes,
      aprobaciones_30_dias: aprobaciones,
    };
    if (req.user.rol === 'admin') {
      const pagos = await Pago.find({ estado: 'aprobado', creado_en: { $gte: addDays(now, -30) } }, { monto: 1, moneda: 1 }).lean();
      const ingresos = {};
      for (const p of pagos) ingresos[p.moneda] = (ingresos[p.moneda] ?? 0) + p.monto;
      resumen.pagos_30_dias = { cantidad: pagos.length, ingresos };
    }
    res.json({
      resumen,
      integraciones: {
        bunny: bunny.enabled,
        mercadopago: config.mercadopago.enabled,
        mercadopago_prueba: config.mercadopago.testMode,
        email: mailer.enabled,
      },
    });
  });

  // --- Cursos ---
  router.get('/cursos', async (req, res) => {
    const now = new Date();
    const cursos = await Curso.find({}).sort({ orden: 1, creado_en: 1 }).lean();
    const ids = cursos.map((c) => c._id);
    const [modulos, accesos] = await Promise.all([
      Modulo.find({ curso: { $in: ids } }, { curso: 1, publicado: 1 }).lean(),
      Acceso.find({ curso: { $in: ids }, fecha_expiracion: { $gt: now } }, { curso: 1 }).lean(),
    ]);
    const cuenta = (lista, filtro = () => true) => {
      const m = new Map();
      for (const x of lista) if (filtro(x)) m.set(String(x.curso), (m.get(String(x.curso)) ?? 0) + 1);
      return m;
    };
    const total = cuenta(modulos);
    const pub = cuenta(modulos, (m) => m.publicado);
    const vigentes = cuenta(accesos);
    res.json({
      cursos: cursos.map((c) =>
        serializeCurso(c, {
          modulos: total.get(String(c._id)) ?? 0,
          modulos_publicados: pub.get(String(c._id)) ?? 0,
          accesos_vigentes: vigentes.get(String(c._id)) ?? 0,
        }),
      ),
      mercadopago: { habilitado: config.mercadopago.enabled, prueba: config.mercadopago.testMode },
    });
  });

  router.post('/cursos', admin, validate(cursoCreate), async (req, res) => {
    const ultimo = await Curso.findOne({}, { orden: 1 }).sort({ orden: -1 }).lean();
    const curso = await Curso.create({
      ...req.valid.body,
      slug: await slugLibre(req.valid.body.titulo),
      orden: (ultimo?.orden ?? 0) + 1,
      publicado: false,
    });
    logger.info('Curso creado', { cursoId: curso.id, por: req.user.id });
    res.status(201).json({ curso: serializeCurso(curso) });
  });

  router.post('/cursos/orden', admin, validate(ordenCursosSchema), async (req, res) => {
    const { ids } = req.valid.body;
    const total = await Curso.countDocuments({});
    const encontrados = await Curso.countDocuments({ _id: { $in: ids } });
    if (encontrados !== ids.length || total !== ids.length || new Set(ids).size !== ids.length) {
      throw new HttpError(400, 'La lista de cursos no es válida. Recargá la página e intentá de nuevo.', { code: 'orden_invalido' });
    }
    await Promise.all(ids.map((id, i) => Curso.updateOne({ _id: id }, { $set: { orden: i + 1 } })));
    const cursos = await Curso.find({}).sort({ orden: 1 }).lean();
    res.json({ cursos: cursos.map((c) => serializeCurso(c)) });
  });

  router.get('/cursos/:id', validateObjectId(), async (req, res) => {
    const curso = await findCurso(req.params.id);
    const [modulos, publicados, accesosVigentes, pagos] = await Promise.all([
      Modulo.countDocuments({ curso: curso._id }),
      Modulo.countDocuments({ curso: curso._id, publicado: true }),
      Acceso.countDocuments({ curso: curso._id, fecha_expiracion: { $gt: new Date() } }),
      Pago.countDocuments({ curso: curso._id }),
    ]);
    res.json({
      curso: serializeCurso(curso, {
        modulos,
        modulos_publicados: publicados,
        accesos_vigentes: accesosVigentes,
        pagos,
        eliminacion: await estadoEliminacion(curso),
      }),
      mercadopago: { habilitado: config.mercadopago.enabled, prueba: config.mercadopago.testMode },
    });
  });

  router.patch('/cursos/:id', admin, validateObjectId(), validate(cursoPatch), async (req, res) => {
    const curso = await findCurso(req.params.id);
    const { slug, ...campos } = req.valid.body;
    if (slug && slug !== curso.slug) {
      const libre = await slugLibre(slug, { excepto: curso._id });
      if (libre !== slug) {
        throw new HttpError(409, 'Esa dirección ya la usa otro curso. Probá con otra.', {
          code: 'slug_en_uso',
          details: { slug: ['Esa dirección ya la usa otro curso.'] },
        });
      }
      curso.slug = slug;
    }
    Object.assign(curso, campos);
    await curso.save();
    logger.info('Curso actualizado', { cursoId: curso.id, por: req.user.id, cambios: Object.keys(req.valid.body) });
    res.json({ curso: serializeCurso(curso) });
  });

  router.delete('/cursos/:id', admin, validateObjectId(), async (req, res) => {
    const curso = await findCurso(req.params.id);
    const eliminacion = await estadoEliminacion(curso);
    if (!eliminacion.posible) throw new HttpError(409, eliminacion.motivo, { code: eliminacion.code });
    // Las compras que nunca se pagaron (y los cupos anulados) no tienen valor sin el curso.
    const { deletedCount: pagosBorrados } = await Pago.deleteMany({ curso: curso._id });
    await Cupo.deleteMany({ curso: curso._id });
    await Vinculo.updateMany({ cursos: curso._id }, { $pull: { cursos: curso._id } });
    await curso.deleteOne();
    await renumerarCursos();
    logger.info('Curso eliminado', { cursoId: curso.id, por: req.user.id, pagos_sin_completar_borrados: pagosBorrados });
    res.status(204).end();
  });

  // --- Módulos (de un curso) ---
  router.get('/modulos', async (req, res) => {
    const curso = await cursoDelPanel(req.query.curso, { opcional: true });
    if (!curso) return res.json({ curso: null, cursos: [], modulos: [], bunny_habilitado: bunny.enabled });
    const modulos = await Modulo.find({ curso: curso._id }).sort({ orden: 1, creado_en: 1 }).lean();
    const aprobados = await Progreso.find({ modulo: { $in: modulos.map((m) => m._id) }, aprobado_en: { $ne: null } }, { modulo: 1 }).lean();
    const porModulo = new Map();
    for (const p of aprobados) porModulo.set(String(p.modulo), (porModulo.get(String(p.modulo)) ?? 0) + 1);
    res.json({
      curso: serializeCurso(curso),
      cursos: await listaCursos(),
      modulos: modulos.map((m) => ({ ...serializeModuloPanel(m, ctx(req)), aprobados: porModulo.get(String(m._id)) ?? 0 })),
      bunny_habilitado: bunny.enabled,
    });
  });

  router.post('/modulos', validate(moduloCreate), async (req, res) => {
    const { curso: cursoId, ...datos } = req.valid.body;
    const curso = await findCurso(cursoId);
    const modulo = await Modulo.create({ ...datos, curso: curso._id, orden: (await ultimoOrden(curso._id)) + 1, publicado: false });
    logger.info('Módulo creado', { moduloId: modulo.id, cursoId: curso.id, por: req.user.id });
    res.status(201).json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.post('/modulos/orden', validate(ordenSchema), async (req, res) => {
    const { curso: cursoId, ids } = req.valid.body;
    // Hay que mandar todos los módulos del curso, cada uno una sola vez.
    const [encontrados, total] = await Promise.all([
      Modulo.countDocuments({ _id: { $in: ids }, curso: cursoId }),
      Modulo.countDocuments({ curso: cursoId }),
    ]);
    if (encontrados !== ids.length || total !== ids.length || new Set(ids).size !== ids.length) {
      throw new HttpError(400, 'La lista de módulos no es válida. Recargá la página e intentá de nuevo.', { code: 'orden_invalido' });
    }
    await Promise.all(ids.map((id, i) => Modulo.updateOne({ _id: id }, { $set: { orden: i + 1 } })));
    await renumerarModulos(cursoId);
    const modulos = await Modulo.find({ curso: cursoId }).sort({ orden: 1, creado_en: 1 }).lean();
    res.json({ modulos: modulos.map((m) => serializeModuloPanel(m, ctx(req))) });
  });

  // Publica de una vez todos los borradores (de un curso o de todos) que ya tienen el video listo.
  router.post('/modulos/publicar-listos', validate(publicarListosSchema), async (req, res) => {
    const filtro = { publicado: false };
    if (req.valid.body.curso) filtro.curso = req.valid.body.curso;
    const borradores = await Modulo.find(filtro).sort({ orden: 1 });
    let publicados = 0;
    for (const m of borradores) {
      if (faltantesParaPublicar(m).length) continue;
      m.publicado = true;
      await m.save();
      publicados += 1;
    }
    logger.info('Módulos publicados en lote', { publicados, por: req.user.id });
    res.json({ publicados });
  });

  router.get('/modulos/:id', validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id).lean();
    if (!modulo) throw notFound();
    res.json({ modulo: serializeModuloPanel(modulo, ctx(req)), cursos: await listaCursos(), bunny_habilitado: bunny.enabled });
  });

  router.patch('/modulos/:id', validateObjectId(), validate(moduloPatch), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    const { preguntas, curso: destinoId, ...campos } = req.valid.body;
    Object.assign(modulo, campos);
    if (preguntas) modulo.preguntas = toPreguntas(preguntas);
    if (modulo.publicado) {
      const faltan = faltantesParaPublicar(modulo);
      if (faltan.length) {
        throw new HttpError(409, `Para publicar el módulo falta ${faltan.join(' y ')}.`, {
          code: 'modulo_incompleto',
          details: { faltantes: faltan },
        });
      }
    }
    // Mover a otro curso: queda al final del curso nuevo y el anterior se renumera.
    let origen = null;
    if (destinoId && String(destinoId) !== String(modulo.curso)) {
      const destino = await findCurso(destinoId);
      origen = modulo.curso;
      modulo.curso = destino._id;
      modulo.orden = (await ultimoOrden(destino._id)) + 1;
    }
    await modulo.save();
    if (origen) {
      await renumerarModulos(origen);
      logger.info('Módulo movido de curso', { moduloId: modulo.id, de: String(origen), a: String(modulo.curso), por: req.user.id });
    }
    res.json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.delete('/modulos/:id', admin, validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findByIdAndDelete(req.params.id);
    if (!modulo) throw notFound();
    await Progreso.deleteMany({ modulo: modulo._id });
    await renumerarModulos(modulo.curso);
    logger.info('Módulo eliminado', { moduloId: modulo.id, por: req.user.id });
    res.status(204).end();
  });

  // --- Video del módulo (Bunny Stream) ---
  async function aplicarInfoBunny(modulo, info) {
    modulo.video.proveedor = 'bunny';
    modulo.video.bunny_id = info.guid;
    modulo.video.fuentes = [];
    modulo.video.estado = bunnyStatusToEstado(info);
    modulo.video.duracion_segundos = Math.round(Number(info.length) || 0);
    modulo.video.miniatura = bunny.thumbnailUrl(info);
    if (modulo.publicado && !videoListo(modulo)) modulo.publicado = false;
    await modulo.save();
    return modulo;
  }

  // 1) El navegador pide permiso para subir: se crea el video en Bunny y se firman las credenciales TUS.
  router.post('/modulos/:id/video/subida', validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    const creado = await bunny.createVideo(`${String(modulo.orden).padStart(2, '0')} · ${modulo.titulo}`);
    modulo.video = { proveedor: 'bunny', bunny_id: creado.guid, fuentes: [], estado: 'subiendo', duracion_segundos: 0, miniatura: '' };
    modulo.publicado = false;
    await modulo.save();
    res.status(201).json({ bunny_id: creado.guid, subida: bunny.uploadCredentials(creado.guid), titulo: modulo.titulo });
  });

  // 2) Terminada la subida (o para refrescar), se consulta el estado real a Bunny.
  router.post('/modulos/:id/video/sincronizar', validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    if (modulo.video?.proveedor !== 'bunny' || !modulo.video.bunny_id) {
      throw new HttpError(409, 'Este módulo no tiene un video de Bunny Stream.', { code: 'sin_video_bunny' });
    }
    const info = await bunny.getVideo(modulo.video.bunny_id);
    await aplicarInfoBunny(modulo, info);
    res.json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  // Asignar un video que ya está en la biblioteca de Bunny (por ejemplo, subido desde su panel).
  router.put('/modulos/:id/video', validateObjectId(), validate(asignarVideoSchema), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    const info = await bunny.getVideo(req.valid.body.bunny_id);
    await aplicarInfoBunny(modulo, info);
    res.json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.delete('/modulos/:id/video', validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    modulo.video = { proveedor: 'ninguno', bunny_id: null, fuentes: [], estado: 'sin_video', duracion_segundos: 0, miniatura: '' };
    modulo.publicado = false;
    await modulo.save();
    res.json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.get('/bunny/videos', async (req, res) => {
    const search = typeof req.query.buscar === 'string' ? req.query.buscar.slice(0, 100) : '';
    const page = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1);
    const data = await bunny.listVideos({ page, search });
    const usados = await Modulo.find(
      { 'video.bunny_id': { $in: (data?.items ?? []).map((v) => v.guid) } },
      { 'video.bunny_id': 1, orden: 1, titulo: 1, curso: 1 },
    )
      .populate('curso', 'titulo')
      .lean();
    const porVideo = new Map(
      usados.map((m) => [
        m.video.bunny_id,
        {
          id: String(m._id),
          orden: m.orden,
          titulo: m.titulo,
          curso: m.curso ? { id: String(m.curso._id), titulo: m.curso.titulo } : null,
        },
      ]),
    );
    res.json({
      total: data?.totalItems ?? 0,
      pagina: page,
      videos: (data?.items ?? []).map((v) => ({
        bunny_id: v.guid,
        titulo: v.title,
        duracion_segundos: Math.round(Number(v.length) || 0),
        estado: bunnyStatusToEstado(v),
        miniatura_url: bunny.thumbnailUrl(v),
        creado_en: v.dateUploaded ?? null,
        modulo: porVideo.get(v.guid) ?? null,
      })),
    });
  });

  // --- Asignación de toda la biblioteca de Bunny a los módulos (de una vez) ---
  const sinVideo = () => ({ proveedor: 'ninguno', bunny_id: null, fuentes: [], estado: 'sin_video', duracion_segundos: 0, miniatura: '' });

  // La propuesta se arma contra los módulos del curso elegido; los videos que ya están en otro curso
  // se dejan donde están (salvo que el admin los elija a mano).
  router.get('/bunny/asignacion', async (req, res) => {
    const curso = await cursoDelPanel(req.query.curso);
    const [items, todos, cursos] = await Promise.all([
      bunny.listAllVideos(),
      Modulo.find(
        { 'video.proveedor': 'bunny', 'video.bunny_id': { $ne: null } },
        { curso: 1, orden: 1, titulo: 1, 'video.bunny_id': 1 },
      ).lean(),
      Curso.find({}, { titulo: 1 }).lean(),
    ]);
    const titulosCurso = new Map(cursos.map((c) => [String(c._id), c.titulo]));
    const porVideo = new Map(todos.map((m) => [m.video.bunny_id, m]));
    const delCurso = await Modulo.find({ curso: curso._id }).sort({ orden: 1, creado_en: 1 }).lean();
    const videos = ordenarVideos(
      items.map((v) => {
        const m = porVideo.get(v.guid);
        return {
          bunny_id: v.guid,
          titulo: v.title ?? '',
          duracion_segundos: Math.round(Number(v.length) || 0),
          estado: bunnyStatusToEstado(v),
          miniatura_url: bunny.thumbnailUrl(v),
          modulo: m
            ? {
                id: String(m._id),
                orden: m.orden,
                titulo: m.titulo,
                curso: { id: String(m.curso), titulo: titulosCurso.get(String(m.curso)) ?? '' },
                en_este_curso: String(m.curso) === String(curso._id),
              }
            : null,
        };
      }),
    );
    const lista = delCurso.map((m) => ({
      id: String(m._id),
      orden: m.orden,
      titulo: m.titulo,
      publicado: m.publicado,
      preguntas: m.preguntas?.length ?? 0,
      video: { proveedor: m.video?.proveedor ?? 'ninguno', bunny_id: m.video?.bunny_id ?? null, estado: m.video?.estado ?? 'sin_video' },
    }));
    // Los videos de otros cursos no se proponen para este (quedan en «No asignar»).
    const deOtros = videos.filter((v) => v.modulo && !v.modulo.en_este_curso);
    const propios = videos.filter((v) => !v.modulo || v.modulo.en_este_curso);
    const propuesta = new Map(proponerAsignacion(propios, lista).map((p) => [p.bunny_id, p]));
    for (const v of deOtros) propuesta.set(v.bunny_id, { bunny_id: v.bunny_id, accion: 'ninguna', motivo: 'otro_curso' });
    res.json({
      curso: serializeCurso(curso),
      cursos: await listaCursos(),
      videos,
      modulos: lista,
      propuesta: videos.map((v) => propuesta.get(v.bunny_id)),
    });
  });

  router.post('/bunny/asignacion', validate(asignacionSchema), async (req, res) => {
    const { curso: cursoId, asignaciones } = req.valid.body;
    const curso = await findCurso(cursoId);
    // Primero se valida todo; recién después se escribe (nada queda a medias por un dato inválido).
    const videosPedidos = asignaciones.map((a) => a.bunny_id.toLowerCase());
    const modulosPedidos = asignaciones.filter((a) => a.accion === 'asignar').map((a) => a.modulo_id);
    if (new Set(videosPedidos).size !== videosPedidos.length || new Set(modulosPedidos).size !== modulosPedidos.length) {
      throw new HttpError(400, 'Cada video y cada módulo pueden aparecer una sola vez.', { code: 'asignacion_repetida' });
    }
    const items = await bunny.listAllVideos();
    const info = new Map(items.map((v) => [String(v.guid).toLowerCase(), v]));
    if (asignaciones.some((a) => a.accion !== 'ninguna' && !info.has(a.bunny_id.toLowerCase()))) {
      throw new HttpError(400, 'Algunos videos ya no están en la biblioteca de Bunny. Recargá la página.', {
        code: 'bunny_video_no_encontrado',
      });
    }
    const destinos = await Modulo.find({ _id: { $in: modulosPedidos }, curso: curso._id });
    if (destinos.length !== modulosPedidos.length) throw notFound();
    const porId = new Map(destinos.map((m) => [m.id, m]));

    let orden = await ultimoOrden(curso._id);
    const resultado = { asignados: 0, creados: 0, omitidos: 0 };
    for (const a of asignaciones) {
      if (a.accion === 'ninguna') {
        resultado.omitidos += 1;
        continue;
      }
      const v = info.get(a.bunny_id.toLowerCase());
      let modulo;
      if (a.accion === 'crear') {
        orden += 1;
        modulo = new Modulo({ titulo: a.titulo, curso: curso._id, orden, publicado: false });
        resultado.creados += 1;
      } else {
        modulo = porId.get(a.modulo_id);
      }
      await aplicarInfoBunny(modulo, v);
      // Un video va en un solo módulo: si estaba en otro, ese queda sin video (y en borrador).
      await Modulo.updateMany({ _id: { $ne: modulo._id }, 'video.bunny_id': v.guid }, { $set: { video: sinVideo(), publicado: false } });
      resultado.asignados += 1;
    }
    logger.info('Videos de Bunny asignados a los módulos', { ...resultado, cursoId: curso.id, por: req.user.id });
    res.json(resultado);
  });

  // --- Alumnos y su avance (en un curso) ---
  // Por defecto, los alumnos del curso (con acceso, vigente o vencido, o con avance en él);
  // con ?todos=1, todos los alumnos (para ver quién todavía no lo compró).
  router.get('/alumnos', async (req, res) => {
    const curso = await cursoDelPanel(req.query.curso, { opcional: true });
    if (!curso) return res.json({ curso: null, cursos: [], total: 0, pagina: 1, paginas: 1, modulos_publicados: 0, alumnos: [] });
    const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim().slice(0, 80) : '';
    const todos = req.query.todos === '1' || req.query.todos === 'true';
    const page = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1);
    const limit = 50;
    const [publicados, delCurso] = await Promise.all([
      Modulo.find({ curso: curso._id, publicado: true }, { _id: 1 }).lean(),
      Modulo.find({ curso: curso._id }, { _id: 1 }).lean(),
    ]);
    const filtro = { rol: 'alumno' };
    if (!todos) {
      const [conAcceso, conAvance] = await Promise.all([
        Acceso.distinct('usuario', { curso: curso._id }),
        Progreso.distinct('usuario', { modulo: { $in: delCurso.map((m) => m._id) } }),
      ]);
      filtro._id = { $in: [...conAcceso, ...conAvance] };
    }
    if (buscar) {
      const re = new RegExp(escapeRegex(buscar), 'i');
      filtro.$or = [{ nombre: re }, { email: re }];
    }
    const [total, alumnos] = await Promise.all([
      User.countDocuments(filtro),
      User.find(filtro)
        .sort({ creado_en: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);
    const ids = alumnos.map((a) => a._id);
    const idsPublicados = publicados.map((m) => m._id);
    const [progresos, accesos] = await Promise.all([
      Progreso.find({ usuario: { $in: ids }, modulo: { $in: idsPublicados } }, { usuario: 1, aprobado_en: 1, actualizado_en: 1 }).lean(),
      Acceso.find({ usuario: { $in: ids }, curso: curso._id }).lean(),
    ]);
    const accesoPorAlumno = new Map(accesos.map((a) => [String(a.usuario), a]));
    const porAlumno = new Map();
    for (const p of progresos) {
      const k = String(p.usuario);
      const acc = porAlumno.get(k) ?? { aprobados: 0, ultima_actividad: null };
      if (p.aprobado_en) acc.aprobados += 1;
      if (!acc.ultima_actividad || p.actualizado_en > acc.ultima_actividad) acc.ultima_actividad = p.actualizado_en;
      porAlumno.set(k, acc);
    }
    res.json({
      curso: serializeCurso(curso),
      cursos: await listaCursos(),
      total,
      pagina: page,
      paginas: Math.max(1, Math.ceil(total / limit)),
      modulos_publicados: idsPublicados.length,
      alumnos: alumnos.map((a) =>
        serializeUsuario(a, {
          acceso: checkCourseAccess(a, curso, accesoPorAlumno.get(String(a._id))),
          avance: porAlumno.get(String(a._id)) ?? { aprobados: 0, ultima_actividad: null },
        }),
      ),
    });
  });

  // Ficha: acceso y avance en cada curso (los publicados y aquellos en los que tiene acceso).
  router.get('/alumnos/:id', validateObjectId(), async (req, res) => {
    const alumno = await User.findById(req.params.id).lean();
    if (!alumno) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    const [cursos, accesos, progresos, anotadoPor, comoInstructor] = await Promise.all([
      Curso.find({}).sort({ orden: 1, creado_en: 1 }).lean(),
      accesosDe(alumno._id),
      Progreso.find({ usuario: alumno._id }).lean(),
      Vinculo.find({ alumno: alumno._id }).populate('instructor', 'nombre').populate('cursos', 'titulo').lean(),
      alumno.rol === 'instructor' ? Promise.all([cuposPorCurso(alumno._id), Vinculo.countDocuments({ instructor: alumno._id })]) : null,
    ]);
    const visibles = cursos.filter((c) => c.publicado || accesos.has(String(c._id)));
    const modulos = await Modulo.find({ curso: { $in: visibles.map((c) => c._id) }, publicado: true })
      .sort({ orden: 1, creado_en: 1 })
      .lean();
    res.json({
      alumno: serializeUsuario(alumno),
      email_habilitado: mailer.enabled,
      // Instructores que lo anotaron (y en qué cursos).
      anotado_por: anotadoPor
        .filter((v) => v.instructor)
        .map((v) => ({ id: String(v.instructor._id), nombre: v.instructor.nombre, cursos: v.cursos.map((c) => c.titulo) })),
      // Si es instructor: sus cupos por curso y cuántos alumnos anotó.
      instructor: comoInstructor
        ? {
            alumnos: comoInstructor[1],
            cupos: cursos
              .filter((c) => comoInstructor[0][String(c._id)] || (c.publicado && !c.gratis))
              .map((c) => ({
                curso: { id: String(c._id), titulo: c.titulo, publicado: c.publicado },
                ...(comoInstructor[0][String(c._id)] ?? { disponibles: 0, asignados: 0 }),
              })),
          }
        : null,
      cursos: visibles.map((c) => {
        const propios = modulos.filter((m) => String(m.curso) === String(c._id));
        const states = buildCourseState(propios, progresos, { staff: false });
        return {
          curso: serializeCurso(c),
          acceso: checkCourseAccess(alumno, c, accesos.get(String(c._id))),
          modulos: states.map((s, i) => ({
            id: String(s.modulo._id),
            orden: i + 1,
            titulo: s.modulo.titulo,
            estado: s.estado,
            progreso: serializeProgress(s.progreso),
            intentos: (s.progreso?.intentos ?? [])
              .slice()
              .reverse()
              .map((it) => ({ fecha: it.fecha, aciertos: it.aciertos, total: it.total, porcentaje: it.porcentaje, aprobado: it.aprobado })),
          })),
        };
      }),
    });
  });

  // --- Solo administradores ---
  router.get('/usuarios', admin, async (req, res) => {
    const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim().slice(0, 80) : '';
    const rol = typeof req.query.rol === 'string' && ROLES.includes(req.query.rol) ? req.query.rol : null;
    const page = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1);
    const limit = 50;
    const filtro = {};
    if (rol) filtro.rol = rol;
    if (buscar) {
      const re = new RegExp(escapeRegex(buscar), 'i');
      filtro.$or = [{ nombre: re }, { email: re }];
    }
    const [total, usuarios] = await Promise.all([
      User.countDocuments(filtro),
      User.find(filtro)
        .sort({ creado_en: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);
    const vigentes = await Acceso.find(
      { usuario: { $in: usuarios.map((u) => u._id) }, fecha_expiracion: { $gt: new Date() } },
      { usuario: 1 },
    ).lean();
    const porUsuario = new Map();
    for (const a of vigentes) porUsuario.set(String(a.usuario), (porUsuario.get(String(a.usuario)) ?? 0) + 1);
    res.json({
      total,
      pagina: page,
      paginas: Math.max(1, Math.ceil(total / limit)),
      usuarios: usuarios.map((u) => serializeUsuario(u, { cursos_vigentes: porUsuario.get(String(u._id)) ?? 0 })),
    });
  });

  router.patch('/usuarios/:id', admin, validateObjectId(), validate(usuarioPatch), async (req, res) => {
    const usuario = await User.findById(req.params.id);
    if (!usuario) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    const { rol, activo, acceso } = req.valid.body;

    if (usuario.id === req.user.id && rol && rol !== 'admin') {
      throw new HttpError(400, 'No podés quitarte el rol de administrador a vos mismo.', { code: 'autodegradacion' });
    }
    if (usuario.id === req.user.id && activo === false) {
      throw new HttpError(400, 'No podés desactivar tu propia cuenta.', { code: 'autodesactivacion' });
    }
    if (rol) usuario.rol = rol;
    if (activo !== undefined) {
      usuario.activo = activo;
      usuario.fecha_desactivacion = activo ? null : new Date();
    }
    await usuario.save();

    let accesoCurso = null;
    if (acceso) {
      const curso = await findCurso(acceso.curso);
      const doc =
        acceso.accion === 'extender'
          ? await sumarDias({ usuario: usuario._id, curso: curso._id, dias: acceso.dias, origen: 'manual' })
          : await quitarAcceso({ usuario: usuario._id, curso: curso._id });
      accesoCurso = { curso: serializeCurso(curso), ...checkCourseAccess(usuario, curso, doc) };
    }
    logger.info('Usuario actualizado desde el panel', { userId: usuario.id, por: req.user.id, cambios: Object.keys(req.valid.body) });
    res.json({ usuario: serializeUsuario(usuario.toObject()), acceso: accesoCurso });
  });

  // Eliminar una cuenta con todos sus datos personales, como la baja desde Mi cuenta: los cobros
  // quedan registrados sin datos personales. La cuenta propia se elimina desde Mi cuenta.
  router.delete('/usuarios/:id', admin, validateObjectId(), async (req, res) => {
    const usuario = await User.findById(req.params.id).lean();
    if (!usuario) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    if (String(usuario._id) === req.user.id) {
      throw new HttpError(400, 'No podés eliminar tu propia cuenta desde el panel: hacelo desde Mi cuenta.', { code: 'autoeliminacion' });
    }
    await eliminarCuentas([usuario._id]);
    logger.info('Cuenta eliminada desde el panel', { userId: String(usuario._id), rol: usuario.rol, por: req.user.id });
    res.status(204).end();
  });

  // Enlace para que la persona elija una contraseña nueva: se le manda por email o el admin lo copia
  // (por ejemplo, para mandarlo por WhatsApp). Vence en 24 horas y se puede usar una sola vez.
  router.post('/usuarios/:id/restablecer', admin, validateObjectId(), validate(restablecerSchema), async (req, res) => {
    const usuario = await User.findById(req.params.id);
    if (!usuario) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    const minutos = 24 * 60;
    if (req.valid.body.enviar && !mailer.enabled) {
      throw new HttpError(503, 'El envío de emails no está configurado: generá el enlace y mandáselo vos.', {
        code: 'email_no_configurado',
      });
    }
    if (req.valid.body.enviar) {
      const { expira_en } = await passwords.enviarEnlace(usuario, minutos);
      logger.info('Enlace para restablecer la contraseña enviado por un admin', { userId: usuario.id, por: req.user.id });
      return res.json({ enviado: true, email: usuario.email, expira_en });
    }
    const { url, expira_en } = await passwords.crearEnlace(usuario, minutos);
    logger.info('Enlace para restablecer la contraseña generado por un admin', { userId: usuario.id, por: req.user.id });
    return res.json({ url, expira_en });
  });

  // Cupos de un instructor: agregar (pagados por transferencia, cortesías) o quitar los que no usó.
  router.post('/usuarios/:id/cupos', admin, validateObjectId(), validate(cuposSchema), async (req, res) => {
    const instructor = await User.findById(req.params.id);
    if (!instructor) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    if (instructor.rol !== 'instructor') {
      throw new HttpError(409, 'Solo los instructores tienen cupos. Cambiale el rol primero.', { code: 'no_es_instructor' });
    }
    const curso = await Curso.findById(req.valid.body.curso);
    if (!curso) throw new HttpError(404, 'No encontramos ese curso.', { code: 'curso_no_encontrado' });
    const { accion, cantidad } = req.valid.body;
    if (accion === 'agregar') {
      const cupos = await instructores.agregarCupos({ instructor, curso, cantidad });
      logger.info('Cupos agregados por un admin', { instructor: instructor.id, curso: curso.id, cantidad, por: req.user.id });
      return res.json({ cupos: cupos[curso.id] ?? { disponibles: 0, asignados: 0 }, cambiados: cantidad });
    }
    const { quitados, cupos } = await instructores.quitarCupos({ instructor, curso, cantidad });
    logger.info('Cupos quitados por un admin', { instructor: instructor.id, curso: curso.id, quitados, por: req.user.id });
    return res.json({ cupos: cupos[curso.id] ?? { disponibles: 0, asignados: 0 }, cambiados: quitados });
  });

  router.get('/pagos', admin, async (req, res) => {
    const pagos = await Pago.find({})
      .sort({ creado_en: -1 })
      .limit(200)
      .populate('usuario', 'nombre email')
      .populate('curso', 'slug titulo')
      .lean();
    res.json({
      pagos: pagos.map((p) => ({
        ...serializePago(p),
        usuario: p.usuario ? { id: String(p.usuario._id), nombre: p.usuario.nombre, email: p.usuario.email } : null,
      })),
    });
  });

  return router;
}
