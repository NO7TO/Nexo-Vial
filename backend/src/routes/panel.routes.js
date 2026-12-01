import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Modulo, Progreso, Pago, User, ROLES, faltantesParaPublicar, videoListo } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { addDays, DAY_MS } from '../utils/dates.js';
import { checkUserAccess } from '../services/access.service.js';
import { getSettings, updateSettings } from '../services/settings.service.js';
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
});

const ordenSchema = z.object({ ids: z.array(objectId).min(1).max(500) });
const bunnyId = z
  .string()
  .trim()
  .regex(/^[a-f0-9-]{36}$/i, 'Identificador de video de Bunny inválido.');
const asignarVideoSchema = z.object({ bunny_id: bunnyId });
const asignacionSchema = z.object({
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
      z.object({ accion: z.literal('extender'), dias: z.coerce.number().int().min(1).max(3650) }),
      z.object({ accion: z.literal('quitar') }),
    ])
    .optional(),
});

const ajustesSchema = z.object({
  titulo: z.string().trim().min(3).max(120).optional(),
  precio: z.coerce.number().min(0).max(100_000_000).optional(),
  moneda: z.enum(['UYU', 'USD']).optional(),
  dias_acceso: z.coerce.number().int().min(1).max(3650).optional(),
});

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
    fecha_expiracion: u.fecha_expiracion,
    proveedores: u.proveedores,
    ultimo_login: u.ultimo_login,
    creado_en: u.creado_en,
    acceso: checkUserAccess(u),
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

async function renumerarModulos() {
  const modulos = await Modulo.find({}, { _id: 1, orden: 1 }).sort({ orden: 1, creado_en: 1 }).lean();
  await Promise.all(modulos.map((m, i) => (m.orden === i + 1 ? null : Modulo.updateOne({ _id: m._id }, { $set: { orden: i + 1 } }))));
}

export function createPanelRouter({ config, storage, bunny, logger }) {
  const router = Router();
  const staff = requireRole('instructor', 'admin');
  const admin = requireRole('admin');
  const ctx = (req) => ({ storage, baseUrl: resolveBaseUrl(req, config) });

  router.use(staff);

  // --- Resumen ---
  router.get('/resumen', async (req, res) => {
    const now = new Date();
    const [modulos, publicados, alumnos, conAcceso, aprobaciones] = await Promise.all([
      Modulo.countDocuments({}),
      Modulo.countDocuments({ publicado: true }),
      User.countDocuments({ rol: 'alumno' }),
      User.countDocuments({ rol: 'alumno', activo: true, fecha_expiracion: { $gt: now } }),
      Progreso.countDocuments({ aprobado_en: { $gte: addDays(now, -30) } }),
    ]);
    const resumen = { modulos, publicados, alumnos, con_acceso: conAcceso, aprobaciones_30_dias: aprobaciones };
    if (req.user.rol === 'admin') {
      const pagos = await Pago.find({ estado: 'aprobado', creado_en: { $gte: addDays(now, -30) } }, { monto: 1, moneda: 1 }).lean();
      const ingresos = {};
      for (const p of pagos) ingresos[p.moneda] = (ingresos[p.moneda] ?? 0) + p.monto;
      resumen.pagos_30_dias = { cantidad: pagos.length, ingresos };
    }
    res.json({
      resumen,
      integraciones: { bunny: bunny.enabled, mercadopago: config.mercadopago.enabled, mercadopago_prueba: config.mercadopago.testMode },
    });
  });

  // --- Módulos ---
  router.get('/modulos', async (req, res) => {
    const modulos = await Modulo.find({}).sort({ orden: 1, creado_en: 1 }).lean();
    const aprobados = await Progreso.find({ aprobado_en: { $ne: null } }, { modulo: 1 }).lean();
    const porModulo = new Map();
    for (const p of aprobados) porModulo.set(String(p.modulo), (porModulo.get(String(p.modulo)) ?? 0) + 1);
    res.json({
      modulos: modulos.map((m) => ({ ...serializeModuloPanel(m, ctx(req)), aprobados: porModulo.get(String(m._id)) ?? 0 })),
      bunny_habilitado: bunny.enabled,
    });
  });

  router.post('/modulos', validate(moduloCreate), async (req, res) => {
    const ultimo = await Modulo.findOne({}, { orden: 1 }).sort({ orden: -1 }).lean();
    const modulo = await Modulo.create({ ...req.valid.body, orden: (ultimo?.orden ?? 0) + 1, publicado: false });
    logger.info('Módulo creado', { moduloId: modulo.id, por: req.user.id });
    res.status(201).json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.post('/modulos/orden', validate(ordenSchema), async (req, res) => {
    const { ids } = req.valid.body;
    // Hay que mandar todos los módulos, cada uno una sola vez.
    const [encontrados, total] = await Promise.all([Modulo.countDocuments({ _id: { $in: ids } }), Modulo.countDocuments({})]);
    if (encontrados !== ids.length || total !== ids.length || new Set(ids).size !== ids.length) {
      throw new HttpError(400, 'La lista de módulos no es válida. Recargá la página e intentá de nuevo.', { code: 'orden_invalido' });
    }
    await Promise.all(ids.map((id, i) => Modulo.updateOne({ _id: id }, { $set: { orden: i + 1 } })));
    await renumerarModulos();
    const modulos = await Modulo.find({}).sort({ orden: 1, creado_en: 1 }).lean();
    res.json({ modulos: modulos.map((m) => serializeModuloPanel(m, ctx(req))) });
  });

  router.get('/modulos/:id', validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id).lean();
    if (!modulo) throw notFound();
    res.json({ modulo: serializeModuloPanel(modulo, ctx(req)), bunny_habilitado: bunny.enabled });
  });

  router.patch('/modulos/:id', validateObjectId(), validate(moduloPatch), async (req, res) => {
    const modulo = await Modulo.findById(req.params.id);
    if (!modulo) throw notFound();
    const { preguntas, ...campos } = req.valid.body;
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
    await modulo.save();
    res.json({ modulo: serializeModuloPanel(modulo.toObject(), ctx(req)) });
  });

  router.delete('/modulos/:id', admin, validateObjectId(), async (req, res) => {
    const modulo = await Modulo.findByIdAndDelete(req.params.id);
    if (!modulo) throw notFound();
    await Progreso.deleteMany({ modulo: modulo._id });
    await renumerarModulos();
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
      { 'video.bunny_id': 1, orden: 1, titulo: 1 },
    ).lean();
    const porVideo = new Map(usados.map((m) => [m.video.bunny_id, { id: String(m._id), orden: m.orden, titulo: m.titulo }]));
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

  router.get('/bunny/asignacion', async (req, res) => {
    const [items, modulos] = await Promise.all([bunny.listAllVideos(), Modulo.find({}).sort({ orden: 1, creado_en: 1 }).lean()]);
    const porVideo = new Map(modulos.filter((m) => m.video?.proveedor === 'bunny' && m.video.bunny_id).map((m) => [m.video.bunny_id, m]));
    const videos = ordenarVideos(
      items.map((v) => {
        const m = porVideo.get(v.guid);
        return {
          bunny_id: v.guid,
          titulo: v.title ?? '',
          duracion_segundos: Math.round(Number(v.length) || 0),
          estado: bunnyStatusToEstado(v),
          miniatura_url: bunny.thumbnailUrl(v),
          modulo: m ? { id: String(m._id), orden: m.orden, titulo: m.titulo } : null,
        };
      }),
    );
    const lista = modulos.map((m) => ({
      id: String(m._id),
      orden: m.orden,
      titulo: m.titulo,
      publicado: m.publicado,
      preguntas: m.preguntas?.length ?? 0,
      video: { proveedor: m.video?.proveedor ?? 'ninguno', bunny_id: m.video?.bunny_id ?? null, estado: m.video?.estado ?? 'sin_video' },
    }));
    res.json({ videos, modulos: lista, propuesta: proponerAsignacion(videos, lista) });
  });

  router.post('/bunny/asignacion', validate(asignacionSchema), async (req, res) => {
    const { asignaciones } = req.valid.body;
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
    const destinos = await Modulo.find({ _id: { $in: modulosPedidos } });
    if (destinos.length !== modulosPedidos.length) throw notFound();
    const porId = new Map(destinos.map((m) => [m.id, m]));

    const ultimo = await Modulo.findOne({}, { orden: 1 }).sort({ orden: -1 }).lean();
    let orden = ultimo?.orden ?? 0;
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
        modulo = new Modulo({ titulo: a.titulo, orden, publicado: false });
        resultado.creados += 1;
      } else {
        modulo = porId.get(a.modulo_id);
      }
      await aplicarInfoBunny(modulo, v);
      // Un video va en un solo módulo: si estaba en otro, ese queda sin video (y en borrador).
      await Modulo.updateMany({ _id: { $ne: modulo._id }, 'video.bunny_id': v.guid }, { $set: { video: sinVideo(), publicado: false } });
      resultado.asignados += 1;
    }
    logger.info('Videos de Bunny asignados a los módulos', { ...resultado, por: req.user.id });
    res.json(resultado);
  });

  // Publica de una vez todos los borradores que ya tienen el video listo.
  router.post('/modulos/publicar-listos', async (req, res) => {
    const borradores = await Modulo.find({ publicado: false }).sort({ orden: 1 });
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

  // --- Alumnos y su avance ---
  router.get('/alumnos', async (req, res) => {
    const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim().slice(0, 80) : '';
    const page = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1);
    const limit = 50;
    const filtro = { rol: 'alumno' };
    if (buscar) {
      const re = new RegExp(escapeRegex(buscar), 'i');
      filtro.$or = [{ nombre: re }, { email: re }];
    }
    const [total, alumnos, publicados] = await Promise.all([
      User.countDocuments(filtro),
      User.find(filtro)
        .sort({ creado_en: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Modulo.find({ publicado: true }, { _id: 1 }).lean(),
    ]);
    const idsPublicados = new Set(publicados.map((m) => String(m._id)));
    const progresos = await Progreso.find(
      { usuario: { $in: alumnos.map((a) => a._id) } },
      { usuario: 1, modulo: 1, aprobado_en: 1, actualizado_en: 1 },
    ).lean();
    const porAlumno = new Map();
    for (const p of progresos) {
      const k = String(p.usuario);
      const acc = porAlumno.get(k) ?? { aprobados: 0, ultima_actividad: null };
      if (p.aprobado_en && idsPublicados.has(String(p.modulo))) acc.aprobados += 1;
      if (!acc.ultima_actividad || p.actualizado_en > acc.ultima_actividad) acc.ultima_actividad = p.actualizado_en;
      porAlumno.set(k, acc);
    }
    res.json({
      total,
      pagina: page,
      paginas: Math.max(1, Math.ceil(total / limit)),
      modulos_publicados: idsPublicados.size,
      alumnos: alumnos.map((a) =>
        serializeUsuario(a, { avance: porAlumno.get(String(a._id)) ?? { aprobados: 0, ultima_actividad: null } }),
      ),
    });
  });

  router.get('/alumnos/:id', validateObjectId(), async (req, res) => {
    const alumno = await User.findById(req.params.id).lean();
    if (!alumno) throw new HttpError(404, 'No encontramos ese usuario.', { code: 'usuario_no_encontrado' });
    const [modulos, progresos] = await Promise.all([
      Modulo.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean(),
      Progreso.find({ usuario: alumno._id }).lean(),
    ]);
    const states = buildCourseState(modulos, progresos, { staff: false });
    res.json({
      alumno: serializeUsuario(alumno),
      modulos: states.map((s) => ({
        id: String(s.modulo._id),
        orden: s.modulo.orden,
        titulo: s.modulo.titulo,
        estado: s.estado,
        progreso: serializeProgress(s.progreso),
        intentos: (s.progreso?.intentos ?? [])
          .slice()
          .reverse()
          .map((i) => ({ fecha: i.fecha, aciertos: i.aciertos, total: i.total, porcentaje: i.porcentaje, aprobado: i.aprobado })),
      })),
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
    res.json({ total, pagina: page, paginas: Math.max(1, Math.ceil(total / limit)), usuarios: usuarios.map((u) => serializeUsuario(u)) });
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
    if (acceso?.accion === 'extender') {
      const now = new Date();
      const desde = usuario.fecha_expiracion && usuario.fecha_expiracion > now ? usuario.fecha_expiracion : now;
      usuario.fecha_expiracion = addDays(desde, acceso.dias);
      usuario.activo = true;
      usuario.fecha_desactivacion = null;
    } else if (acceso?.accion === 'quitar') {
      usuario.fecha_expiracion = new Date(Date.now() - DAY_MS / 24);
    }
    await usuario.save();
    logger.info('Usuario actualizado desde el panel', { userId: usuario.id, por: req.user.id, cambios: Object.keys(req.valid.body) });
    res.json({ usuario: serializeUsuario(usuario.toObject()) });
  });

  router.get('/pagos', admin, async (req, res) => {
    const pagos = await Pago.find({}).sort({ creado_en: -1 }).limit(200).populate('usuario', 'nombre email').lean();
    res.json({
      pagos: pagos.map((p) => ({
        ...serializePago(p),
        usuario: p.usuario ? { id: String(p.usuario._id), nombre: p.usuario.nombre, email: p.usuario.email } : null,
      })),
    });
  });

  router.get('/ajustes', admin, async (_req, res) => {
    res.json({
      ajustes: await getSettings(config),
      mercadopago: { habilitado: config.mercadopago.enabled, prueba: config.mercadopago.testMode },
    });
  });

  router.put('/ajustes', admin, validate(ajustesSchema), async (req, res) => {
    const ajustes = await updateSettings(config, req.valid.body);
    logger.info('Ajustes del curso actualizados', { por: req.user.id });
    res.json({ ajustes });
  });

  return router;
}
