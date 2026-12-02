// Lógica del curso: desbloqueo en orden, avance del video y corrección de las evaluaciones.
// Las funciones puras (sin base de datos) están separadas para testearlas fácilmente.
import { Curso, Modulo, Progreso, isStaff, tieneEvaluacion, MAX_INTENTOS_GUARDADOS } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';

export const ESTADO = Object.freeze({
  BLOQUEADO: 'bloqueado',
  DISPONIBLE: 'disponible',
  EN_CURSO: 'en_curso',
  EVALUACION: 'evaluacion',
  APROBADO: 'aprobado',
});

const moduloNoEncontrado = () => new HttpError(404, 'No encontramos ese módulo.', { code: 'modulo_no_encontrado' });

// ---------------------------------------------------------------------------
// Serialización
// ---------------------------------------------------------------------------

export function moduleThumbnail(modulo, { storage, baseUrl }) {
  return storage.thumbnailUrl({ baseUrl, video: { miniatura: modulo.video?.miniatura } });
}

/** Datos públicos de un módulo (sin preguntas ni URLs de reproducción). */
export function serializeModuleSummary(m, ctx) {
  return {
    id: String(m._id),
    orden: m.orden,
    titulo: m.titulo,
    descripcion: m.descripcion,
    seccion: m.seccion,
    duracion_segundos: m.video?.duracion_segundos ?? 0,
    miniatura_url: moduleThumbnail(m, ctx),
    preguntas: m.preguntas?.length ?? 0,
  };
}

/** Preguntas tal como las ve el alumno: sin marcar cuál es la correcta. */
export function sanitizeQuestions(preguntas = []) {
  return preguntas.map((p) => ({
    id: String(p._id),
    enunciado: p.enunciado,
    opciones: p.opciones.map((o) => ({ id: String(o._id), texto: o.texto })),
  }));
}

export function serializeProgress(p) {
  const ultimo = p?.intentos?.at(-1);
  return {
    video_visto: Boolean(p?.video?.visto_en),
    posicion_max: Math.floor(p?.video?.posicion_max ?? 0),
    intentos: p?.intentos?.length ?? 0,
    ultimo_intento: ultimo
      ? { fecha: ultimo.fecha, aciertos: ultimo.aciertos, total: ultimo.total, porcentaje: ultimo.porcentaje, aprobado: ultimo.aprobado }
      : null,
    aprobado_en: p?.aprobado_en ?? null,
  };
}

// ---------------------------------------------------------------------------
// Reglas (funciones puras)
// ---------------------------------------------------------------------------

/**
 * Estado de cada módulo para un usuario. Los alumnos avanzan en orden: un módulo se desbloquea
 * cuando aprobaron todos los anteriores. Instructores y administradores ven todo desbloqueado.
 * Un módulo sin preguntas (sin evaluación) queda aprobado al terminar de ver el video.
 */
export function buildCourseState(modulos, progresos, { staff = false } = {}) {
  const porModulo = new Map(progresos.map((p) => [String(p.modulo), p]));
  let anterioresAprobados = true;
  return modulos.map((modulo) => {
    const progreso = porModulo.get(String(modulo._id)) ?? null;
    const aprobado = Boolean(progreso?.aprobado_en) || (!tieneEvaluacion(modulo) && Boolean(progreso?.video?.visto_en));
    const desbloqueado = staff || anterioresAprobados;
    let estado;
    if (aprobado) estado = ESTADO.APROBADO;
    else if (!desbloqueado) estado = ESTADO.BLOQUEADO;
    else if (progreso?.video?.visto_en) estado = ESTADO.EVALUACION;
    else if ((progreso?.video?.posicion_max ?? 0) > 0 || progreso?.intentos?.length) estado = ESTADO.EN_CURSO;
    else estado = ESTADO.DISPONIBLE;
    anterioresAprobados = anterioresAprobados && aprobado;
    return { modulo, progreso, estado, desbloqueado };
  });
}

export function summarizeCourse(states) {
  const total = states.length;
  const aprobados = states.filter((s) => s.estado === ESTADO.APROBADO).length;
  const actual = states.find((s) => s.desbloqueado && s.estado !== ESTADO.APROBADO) ?? null;
  return {
    total,
    aprobados,
    porcentaje: total ? Math.round((aprobados / total) * 100) : 0,
    completo: total > 0 && aprobados === total,
    modulo_actual: actual ? String(actual.modulo._id) : null,
  };
}

/**
 * Avance del video. El navegador informa la posición mientras se reproduce (cada ~15 s y al
 * terminar). Para que no alcance con adelantar el video, la posición máxima solo crece al ritmo
 * del tiempo real: hasta el doble de lo transcurrido (velocidad 2x) más un margen por cortes.
 */
export function nextWatchState({ video = {}, posicion, duracion, duracionModulo = 0, minimoVisto = 90, now = new Date() }) {
  const prevMax = Math.max(0, video?.posicion_max ?? 0);
  const ultima = video?.ultima_actualizacion ? new Date(video.ultima_actualizacion).getTime() : null;
  const transcurrido = ultima === null ? null : Math.max(0, (now.getTime() - ultima) / 1000);
  const avancePermitido = transcurrido === null ? 15 : Math.min(transcurrido, 60) * 2 + (transcurrido >= 4 ? 10 : 0);
  const posicionValida = Math.max(0, Math.min(Number(posicion) || 0, prevMax + avancePermitido));
  const posicionMax = Math.max(prevMax, posicionValida);
  const duracionReal = duracionModulo > 0 ? duracionModulo : Math.min(Math.max(Number(duracion) || 0, 0), 6 * 3600);
  const visto = Boolean(video?.visto_en) || (duracionReal > 0 && posicionMax >= (duracionReal * minimoVisto) / 100 - 1);
  return { posicion_max: posicionMax, duracion: duracionReal, visto };
}

/** Corrige una evaluación. Las respuestas inválidas o faltantes cuentan como incorrectas. */
export function gradeAnswers(modulo, respuestas = []) {
  const elegidas = new Map(respuestas.map((r) => [String(r.pregunta), String(r.opcion)]));
  const detalle = modulo.preguntas.map((p) => {
    const correcta = p.opciones.find((o) => o.correcta);
    const elegida = elegidas.get(String(p._id)) ?? null;
    const valida = Boolean(elegida) && p.opciones.some((o) => String(o._id) === elegida);
    return {
      pregunta: String(p._id),
      opcion: valida ? elegida : null,
      correcta: valida && String(correcta?._id) === elegida,
      opcion_correcta: correcta ? String(correcta._id) : null,
      explicacion: p.explicacion ?? '',
    };
  });
  const total = detalle.length;
  const aciertos = detalle.filter((d) => d.correcta).length;
  const porcentaje = total ? Math.round((aciertos / total) * 100) : 100;
  return { aciertos, total, porcentaje, aprobado: porcentaje >= (modulo.minimo_aprobacion ?? 100), detalle };
}

// ---------------------------------------------------------------------------
// Acceso a datos
// ---------------------------------------------------------------------------

/** Módulos publicados de un curso, con el estado y el avance del usuario. */
export async function loadCourse(user, curso) {
  const staff = isStaff(user);
  const modulos = await Modulo.find({ curso: curso._id, publicado: true }).sort({ orden: 1, creado_en: 1 }).lean();
  const progresos = await Progreso.find({ usuario: user._id, modulo: { $in: modulos.map((m) => m._id) } }).lean();
  return { states: buildCourseState(modulos, progresos, { staff }), staff };
}

/**
 * Un módulo desbloqueado para el usuario, con su curso, el anterior y el siguiente.
 * Instructores y admins pueden abrir también módulos sin publicar (vista previa).
 * `numero` es la posición entre los módulos publicados del curso (lo que ve el alumno).
 */
export async function findModuleState(user, moduloId, { modulo: precargado = null, curso: cursoPrecargado = null } = {}) {
  const modulo = precargado ?? (await Modulo.findById(moduloId).lean());
  if (!modulo) throw moduloNoEncontrado();
  const curso = cursoPrecargado ?? (modulo.curso ? await Curso.findById(modulo.curso).lean() : null);
  if (!curso) throw moduloNoEncontrado();
  const { states, staff } = await loadCourse(user, curso);
  const index = states.findIndex((s) => String(s.modulo._id) === String(modulo._id));
  if (index === -1) {
    if (!staff) throw moduloNoEncontrado();
    const progreso = await Progreso.findOne({ usuario: user._id, modulo: modulo._id }).lean();
    return {
      curso,
      state: { modulo, progreso, estado: ESTADO.DISPONIBLE, desbloqueado: true },
      numero: modulo.orden,
      anterior: null,
      siguiente: null,
      states,
      staff,
      vistaPrevia: true,
    };
  }
  const state = states[index];
  if (!state.desbloqueado) {
    throw new HttpError(403, 'Primero tenés que aprobar los módulos anteriores.', {
      code: 'modulo_bloqueado',
      extra: { curso: curso.slug },
    });
  }
  return {
    curso,
    state,
    numero: index + 1,
    anterior: states[index - 1] ?? null,
    siguiente: states[index + 1] ?? null,
    states,
    staff,
    vistaPrevia: false,
  };
}

export async function recordWatchProgress({ user, modulo, posicion, duracion, minimoVisto, now = new Date() }) {
  const filter = { usuario: user._id, modulo: modulo._id };
  const actual = await Progreso.findOne(filter).lean();
  const next = nextWatchState({
    video: actual?.video,
    posicion,
    duracion,
    duracionModulo: modulo.video?.duracion_segundos ?? 0,
    minimoVisto,
    now,
  });
  const set = {
    'video.posicion_max': next.posicion_max,
    'video.duracion': next.duracion,
    'video.ultima_actualizacion': now,
  };
  if (next.visto && !actual?.video?.visto_en) set['video.visto_en'] = now;
  // Sin evaluación, ver el video alcanza para aprobar el módulo.
  if (next.visto && !tieneEvaluacion(modulo) && !actual?.aprobado_en) set.aprobado_en = now;
  await Progreso.updateOne(filter, { $set: set }, { upsert: true });
  return { posicion_max: Math.floor(next.posicion_max), duracion: Math.round(next.duracion), video_visto: next.visto };
}

export async function recordAttempt({ user, modulo, resultado, now = new Date() }) {
  await Progreso.updateOne({ usuario: user._id, modulo: modulo._id }, { $setOnInsert: { intentos: [] } }, { upsert: true });
  const progreso = await Progreso.findOne({ usuario: user._id, modulo: modulo._id });
  progreso.intentos.push({
    fecha: now,
    aciertos: resultado.aciertos,
    total: resultado.total,
    porcentaje: resultado.porcentaje,
    aprobado: resultado.aprobado,
    respuestas: resultado.detalle.map(({ pregunta, opcion, correcta }) => ({ pregunta, opcion, correcta })),
  });
  if (progreso.intentos.length > MAX_INTENTOS_GUARDADOS) {
    progreso.intentos.splice(0, progreso.intentos.length - MAX_INTENTOS_GUARDADOS);
  }
  if (resultado.aprobado && !progreso.aprobado_en) progreso.aprobado_en = now;
  await progreso.save();
  return progreso;
}
