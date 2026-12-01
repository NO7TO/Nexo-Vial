import { Router } from 'express';
import { z } from 'zod';
import { Modulo } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { minDate } from '../utils/dates.js';
import { checkUserAccess } from '../services/access.service.js';
import { getSettings } from '../services/settings.service.js';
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

/** El curso requiere acceso vigente (compra activa) salvo para instructores y admins. */
function requireCourseAccess(req, _res, next) {
  const acceso = checkUserAccess(req.user);
  if (acceso.tiene_acceso) return next();
  const mensajes = {
    sin_compra: 'Para ver los módulos tenés que comprar el curso.',
    acceso_expirado: 'Tu acceso al curso venció. Podés renovarlo cuando quieras.',
    usuario_inactivo: 'Tu cuenta está desactivada. Escribinos para reactivarla.',
  };
  return next(new HttpError(403, mensajes[acceso.motivo] ?? 'No tenés acceso al curso.', { code: acceso.motivo }));
}

export function createCourseRouter({ config, storage, tokens, bunny }) {
  const router = Router();

  // Público (landing): datos del curso y temario de los módulos publicados.
  router.get('/', async (req, res) => {
    const [ajustes, modulos] = await Promise.all([
      getSettings(config),
      Modulo.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean(),
    ]);
    const baseUrl = resolveBaseUrl(req, config);
    res.json({
      curso: { ...ajustes, pagos_habilitados: config.mercadopago.enabled && ajustes.precio > 0 },
      // El número que ve el alumno es la posición entre los publicados, no el orden interno.
      modulos: modulos.map((m, i) => ({ ...serializeModuleSummary(m, { storage, baseUrl }), orden: i + 1 })),
    });
  });

  // Estado del curso para el usuario: acceso, avance y estado de cada módulo.
  router.get('/estado', requireAuth, async (req, res) => {
    const acceso = checkUserAccess(req.user);
    const baseUrl = resolveBaseUrl(req, config);
    const { states } = await loadCourse(req.user);
    res.json({
      acceso,
      resumen: summarizeCourse(states),
      modulos: states.map((s, i) => ({
        ...serializeModuleSummary(s.modulo, { storage, baseUrl }),
        orden: i + 1,
        estado: acceso.tiene_acceso ? s.estado : s.estado === ESTADO.APROBADO ? ESTADO.APROBADO : ESTADO.BLOQUEADO,
        progreso: serializeProgress(s.progreso),
      })),
    });
  });

  router.use('/modulos/:id', requireAuth, validateObjectId(), requireCourseAccess);

  // Un módulo: datos, preguntas (sin las respuestas correctas) y avance.
  router.get('/modulos/:id', async (req, res) => {
    const { state, numero, anterior, siguiente, states, vistaPrevia } = await findModuleState(req.user, req.params.id);
    const m = state.modulo;
    const baseUrl = resolveBaseUrl(req, config);
    res.json({
      modulo: {
        ...serializeModuleSummary(m, { storage, baseUrl }),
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
  router.get('/modulos/:id/reproduccion', async (req, res) => {
    const { state } = await findModuleState(req.user, req.params.id);
    const m = state.modulo;
    if (!videoListo(m)) throw new HttpError(409, 'El video de este módulo todavía no está disponible.', { code: 'video_no_disponible' });

    const now = new Date();
    const limites = [new Date(now.getTime() + config.storage.streamTokenMinutes * 60_000)];
    if (req.user.rol === 'alumno' && req.user.fecha_expiracion) limites.push(req.user.fecha_expiracion);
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
  router.post('/modulos/:id/progreso', validate(progresoSchema), async (req, res) => {
    const { state } = await findModuleState(req.user, req.params.id);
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
  router.post('/modulos/:id/evaluacion', validate(evaluacionSchema), async (req, res) => {
    const { state, numero, siguiente, staff } = await findModuleState(req.user, req.params.id);
    const m = state.modulo;
    if (!m.preguntas?.length) throw new HttpError(409, 'Este módulo todavía no tiene preguntas.', { code: 'sin_preguntas' });
    if (!staff && !state.progreso?.video?.visto_en) {
      throw new HttpError(409, 'Primero terminá de ver el video del módulo.', { code: 'video_no_visto' });
    }
    const ultimo = state.progreso?.intentos?.at(-1);
    if (ultimo && Date.now() - new Date(ultimo.fecha).getTime() < 3000) {
      throw new HttpError(429, 'Esperá unos segundos antes de volver a intentarlo.', { code: 'intento_muy_rapido' });
    }

    const resultado = gradeAnswers(m, req.valid.body.respuestas);
    const progreso = await recordAttempt({ user: req.user, modulo: m, resultado });
    const { states } = await loadCourse(req.user);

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
