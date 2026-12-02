import { Router } from 'express';
import { z } from 'zod';
import { Acceso, Curso, Modulo, isStaff } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { minDate } from '../utils/dates.js';
import { accountStatus, checkCourseAccess, MOTIVO } from '../services/access.service.js';
import { accesosDe, findCurso, pagosHabilitados, resumenModulosPorCurso, serializeCurso } from '../services/cursos.service.js';
import {
  ESTADO,
  loadCourse,
  findModuleState,
  sanitizeQuestions,
  serializeModuleSummary,
  serializeProgress,
  summarizeCourse,
  gradeAnswers,
  recordWatchProgress,
  recordAttempt,
} from '../services/course.service.js';
import { videoListo } from '../models/Modulo.js';

const progresoSchema = z.object({
  posicion: z.coerce
    .number()
    .min(0)
    .max(24 * 3600),
  duracion: z.coerce
    .number()
    .min(0)
    .max(24 * 3600)
    .optional()
    .default(0),
});

const evaluacionSchema = z.object({
  respuestas: z.array(z.object({ pregunta: z.string().regex(/^[a-f0-9]{24}$/i), opcion: z.string().regex(/^[a-f0-9]{24}$/i) })).max(100),
});

/** URL pública de esta API: PUBLIC_API_URL o, si no está, la del propio request. */
export function resolveBaseUrl(req, config) {
  return config.publicApiUrl ?? `${req.protocol}://${req.get('host')}`;
}

const MENSAJES_SIN_ACCESO = {
  [MOTIVO.SIN_COMPRA]: 'Para ver los módulos de este curso tenés que comprarlo.',
  [MOTIVO.EXPIRADO]: 'Tu acceso a este curso venció. Podés renovarlo cuando quieras.',
  [MOTIVO.INACTIVO]: 'Tu cuenta está desactivada. Escribinos para reactivarla.',
};

/** Curso visible para quien pregunta: los borradores solo los ven instructores y admins. */
async function cursoVisible(req, idOSlug) {
  const curso = await findCurso(idOSlug);
  if (!curso.publicado && !isStaff(req.user)) throw new HttpError(404, 'No encontramos ese curso.', { code: 'curso_no_encontrado' });
  return curso;
}

/** Estado de los módulos para el alumno: sin acceso, todo bloqueado salvo lo que ya aprobó. */
function modulosConEstado(states, acceso, ctx) {
  return states.map((s, i) => ({
    ...serializeModuleSummary(s.modulo, ctx),
    // El número que ve el alumno es la posición entre los publicados, no el orden interno.
    orden: i + 1,
    estado: acceso.tiene_acceso ? s.estado : s.estado === ESTADO.APROBADO ? ESTADO.APROBADO : ESTADO.BLOQUEADO,
    progreso: serializeProgress(s.progreso),
  }));
}

/** Catálogo y estado de cada curso: /api/cursos */
export function createCursosRouter({ config, storage }) {
  const router = Router();
  const ctx = (req) => ({ storage, baseUrl: resolveBaseUrl(req, config) });
  const conResumen = (c, resumen) => ({
    ...serializeCurso(c, resumen.get(String(c._id)) ?? { modulos: 0, duracion_segundos: 0 }),
    pagos_habilitados: pagosHabilitados(config, c),
  });

  // Público (landing): cursos publicados con su cantidad de módulos, duración y temario.
  router.get('/', async (req, res) => {
    const cursos = await Curso.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean();
    const ids = cursos.map((c) => c._id);
    const [resumen, modulos] = await Promise.all([
      resumenModulosPorCurso(ids),
      Modulo.find({ curso: { $in: ids }, publicado: true })
        .sort({ orden: 1, creado_en: 1 })
        .lean(),
    ]);
    const temario = new Map();
    for (const m of modulos) {
      const lista = temario.get(String(m.curso)) ?? [];
      lista.push(m);
      temario.set(String(m.curso), lista);
    }
    res.json({
      cursos: cursos.map((c) => ({
        ...conResumen(c, resumen),
        temario: (temario.get(String(c._id)) ?? []).map((m, i) => ({ ...serializeModuleSummary(m, ctx(req)), orden: i + 1 })),
      })),
    });
  });

  // Mis cursos: cada curso con el acceso y el avance de la persona (los staff ven también los borradores).
  router.get('/mios', requireAuth, async (req, res) => {
    const cursos = await Curso.find(isStaff(req.user) ? {} : { publicado: true })
      .sort({ orden: 1, creado_en: 1 })
      .lean();
    const [resumen, accesos] = await Promise.all([resumenModulosPorCurso(cursos.map((c) => c._id)), accesosDe(req.user._id)]);
    const items = [];
    for (const c of cursos) {
      const { states } = await loadCourse(req.user, c);
      items.push({
        curso: conResumen(c, resumen),
        acceso: checkCourseAccess(req.user, c, accesos.get(String(c._id))),
        resumen: summarizeCourse(states),
      });
    }
    res.json({ cursos: items, cuenta: accountStatus(req.user) });
  });

  // Público: un curso y su temario.
  router.get('/:slug', async (req, res) => {
    const curso = await cursoVisible(req, req.params.slug);
    const modulos = await Modulo.find({ curso: curso._id, publicado: true }).sort({ orden: 1, creado_en: 1 }).lean();
    const resumen = await resumenModulosPorCurso([curso._id]);
    res.json({
      curso: conResumen(curso, resumen),
      modulos: modulos.map((m, i) => ({ ...serializeModuleSummary(m, ctx(req)), orden: i + 1 })),
    });
  });

  // El curso para la persona: acceso, avance y estado de cada módulo.
  router.get('/:slug/estado', requireAuth, async (req, res) => {
    const curso = await cursoVisible(req, req.params.slug);
    const accesoDoc = await Acceso.findOne({ usuario: req.user._id, curso: curso._id }).lean();
    const acceso = checkCourseAccess(req.user, curso, accesoDoc);
    const { states } = await loadCourse(req.user, curso);
    const resumen = await resumenModulosPorCurso([curso._id]);
    res.json({
      curso: conResumen(curso, resumen),
      acceso,
      resumen: summarizeCourse(states),
      modulos: modulosConEstado(states, acceso, ctx(req)),
    });
  });

  return router;
}

/** Módulos: detalle, reproducción, avance del video y evaluación: /api/modulos/:id */
export function createModulosRouter({ config, storage, tokens, bunny }) {
  const router = Router();
  const ctx = (req) => ({ storage, baseUrl: resolveBaseUrl(req, config) });

  // Cada pedido carga el módulo y su curso y exige acceso vigente a ese curso.
  router.use('/:id', requireAuth, validateObjectId(), async (req, _res, next) => {
    const modulo = await Modulo.findById(req.params.id).lean();
    const curso = modulo?.curso ? await Curso.findById(modulo.curso).lean() : null;
    if (!modulo || !curso || (!curso.publicado && !isStaff(req.user))) {
      throw new HttpError(404, 'No encontramos ese módulo.', { code: 'modulo_no_encontrado' });
    }
    const accesoDoc = await Acceso.findOne({ usuario: req.user._id, curso: curso._id }).lean();
    const acceso = checkCourseAccess(req.user, curso, accesoDoc);
    if (!acceso.tiene_acceso) {
      throw new HttpError(403, MENSAJES_SIN_ACCESO[acceso.motivo] ?? 'No tenés acceso a este curso.', {
        code: acceso.motivo,
        extra: { curso: curso.slug },
      });
    }
    req.ctx = { modulo, curso, acceso };
    next();
  });

  const estado = (req) => findModuleState(req.user, req.params.id, { modulo: req.ctx.modulo, curso: req.ctx.curso });

  // Un módulo: datos, preguntas (sin las respuestas correctas) y avance.
  router.get('/:id', async (req, res) => {
    const { curso, state, numero, anterior, siguiente, states, vistaPrevia } = await estado(req);
    const m = state.modulo;
    res.json({
      curso: { id: String(curso._id), slug: curso.slug, titulo: curso.titulo },
      modulo: {
        ...serializeModuleSummary(m, ctx(req)),
        orden: numero,
        estado: state.estado,
        video_disponible: videoListo(m),
        minimo_aprobacion: m.minimo_aprobacion,
        preguntas: sanitizeQuestions(m.preguntas),
        progreso: serializeProgress(state.progreso),
        vista_previa: vistaPrevia,
        publicado: m.publicado,
      },
      anterior: anterior ? { id: String(anterior.modulo._id), orden: numero - 1, titulo: anterior.modulo.titulo } : null,
      siguiente: siguiente
        ? { id: String(siguiente.modulo._id), orden: numero + 1, titulo: siguiente.modulo.titulo, desbloqueado: siguiente.desbloqueado }
        : null,
      resumen: summarizeCourse(states),
    });
  });

  // Reproducción: URL firmada que vence (Bunny) o fuentes locales con token de streaming.
  router.get('/:id/reproduccion', async (req, res) => {
    const { state } = await estado(req);
    const m = state.modulo;
    if (!videoListo(m)) throw new HttpError(409, 'El video de este módulo todavía no está disponible.', { code: 'video_no_disponible' });

    const now = new Date();
    const limites = [new Date(now.getTime() + config.storage.streamTokenMinutes * 60_000)];
    const { acceso } = req.ctx;
    if (acceso.motivo === MOTIVO.ACTIVO && acceso.fecha_expiracion) limites.push(new Date(acceso.fecha_expiracion));
    const expiresAt = minDate(...limites);

    if (m.video.proveedor === 'bunny') {
      return res.json({ tipo: 'bunny', embed_url: bunny.embedUrl(m.video.bunny_id, expiresAt), expira_en: expiresAt.toISOString() });
    }

    const baseUrl = resolveBaseUrl(req, config);
    const video = { _id: m._id, fuentes: m.video.fuentes };
    const token = storage.needsStreamToken ? tokens.signStream({ userId: req.user.id, videoId: m._id, expiresAt }) : null;
    const expiresInSeconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000);
    const fuentes = await Promise.all(
      m.video.fuentes.map(async (fuente, index) => ({
        url: await storage.sourceUrl({ baseUrl, video, index, token, expiresInSeconds }),
        tipo: fuente.codecs ? `${fuente.tipo}; codecs="${fuente.codecs}"` : fuente.tipo,
      })),
    );
    return res.json({ tipo: 'local', fuentes, expira_en: expiresAt.toISOString() });
  });

  // Avance del video (lo informa el reproductor mientras se ve).
  router.post('/:id/progreso', validate(progresoSchema), async (req, res) => {
    const { state } = await estado(req);
    const resultado = await recordWatchProgress({
      user: req.user,
      modulo: state.modulo,
      posicion: req.valid.body.posicion,
      duracion: req.valid.body.duracion,
      minimoVisto: config.curso.minimoVisto,
    });
    res.json(resultado);
  });

  // Evaluación del módulo: se corrige acá; las respuestas correctas nunca viajan antes al navegador.
  router.post('/:id/evaluacion', validate(evaluacionSchema), async (req, res) => {
    const { curso, state, numero, siguiente, staff } = await estado(req);
    const m = state.modulo;
    if (!m.preguntas?.length) throw new HttpError(409, 'Este módulo no tiene preguntas.', { code: 'sin_preguntas' });
    if (!staff && !state.progreso?.video?.visto_en) {
      throw new HttpError(409, 'Primero terminá de ver el video del módulo.', { code: 'video_no_visto' });
    }
    const ultimo = state.progreso?.intentos?.at(-1);
    if (ultimo && Date.now() - new Date(ultimo.fecha).getTime() < 3000) {
      throw new HttpError(429, 'Esperá unos segundos antes de volver a intentarlo.', { code: 'intento_muy_rapido' });
    }

    const resultado = gradeAnswers(m, req.valid.body.respuestas);
    const progreso = await recordAttempt({ user: req.user, modulo: m, resultado });
    const { states } = await loadCourse(req.user, curso);

    res.json({
      aprobado: resultado.aprobado,
      aciertos: resultado.aciertos,
      total: resultado.total,
      porcentaje: resultado.porcentaje,
      minimo_aprobacion: m.minimo_aprobacion,
      // Si no aprobó, solo se indica qué preguntas estuvieron mal (no cuál era la correcta).
      resultados: resultado.detalle.map((d) =>
        resultado.aprobado
          ? { pregunta: d.pregunta, correcta: d.correcta, opcion_correcta: d.opcion_correcta, explicacion: d.explicacion }
          : { pregunta: d.pregunta, correcta: d.correcta },
      ),
      progreso: serializeProgress(progreso),
      siguiente: siguiente ? { id: String(siguiente.modulo._id), orden: numero + 1, titulo: siguiente.modulo.titulo } : null,
      resumen: summarizeCourse(states),
    });
  });

  return router;
}
