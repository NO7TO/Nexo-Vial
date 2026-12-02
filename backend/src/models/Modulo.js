import mongoose from 'mongoose';

const opcionSchema = new mongoose.Schema({
  texto: { type: String, required: true, trim: true, maxlength: 300 },
  correcta: { type: Boolean, default: false },
});

const preguntaSchema = new mongoose.Schema({
  enunciado: { type: String, required: true, trim: true, maxlength: 500 },
  opciones: {
    type: [opcionSchema],
    validate: [
      { validator: (v) => Array.isArray(v) && v.length >= 2 && v.length <= 6, message: 'Cada pregunta necesita entre 2 y 6 opciones.' },
      { validator: (v) => v.filter((o) => o.correcta).length === 1, message: 'Cada pregunta necesita exactamente una opción correcta.' },
    ],
  },
  // Se muestra al alumno cuando aprueba la evaluación.
  explicacion: { type: String, default: '', trim: true, maxlength: 1000 },
});

const fuenteSchema = new mongoose.Schema(
  {
    // Ruta relativa dentro de media/videos (driver local) o clave dentro del bucket (driver s3).
    archivo: { type: String, required: true, trim: true },
    // MP4 (H.264 + AAC) es compatible con todos los navegadores modernos; WebM (VP9 + Opus) es la alternativa abierta.
    tipo: { type: String, default: 'video/mp4', enum: ['video/mp4', 'video/webm'] },
    // Códecs para el atributo type del <source>: el navegador saltea la fuente si no los soporta.
    codecs: { type: String, default: '', match: /^[a-z0-9., ]*$/i },
  },
  { _id: false },
);

export const VIDEO_ESTADOS = Object.freeze(['sin_video', 'subiendo', 'procesando', 'listo', 'error']);

const videoSchema = new mongoose.Schema(
  {
    // bunny: Bunny Stream (producción) · local: archivos de media/videos (ejemplos y desarrollo).
    proveedor: { type: String, enum: ['ninguno', 'local', 'bunny'], default: 'ninguno' },
    bunny_id: { type: String, trim: true, default: null },
    fuentes: { type: [fuenteSchema], default: [] },
    estado: { type: String, enum: VIDEO_ESTADOS, default: 'sin_video' },
    duracion_segundos: { type: Number, default: 0, min: 0 },
    // Nombre de archivo en media/thumbs o URL absoluta (https://...).
    miniatura: { type: String, default: '' },
  },
  { _id: false },
);

const moduloSchema = new mongoose.Schema(
  {
    // Curso al que pertenece (cada módulo es de un solo curso).
    curso: { type: mongoose.Schema.Types.ObjectId, ref: 'Curso', default: null },
    // Solo para los módulos que vienen de src/content/curso.js o media/catalog.json (sincronización por slug).
    slug: { type: String, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    orden: { type: Number, required: true, min: 1 },
    titulo: { type: String, required: true, trim: true, maxlength: 140 },
    descripcion: { type: String, default: '', trim: true, maxlength: 2000 },
    // Agrupa módulos en la vista del curso (ej. «El vehículo»). Opcional.
    seccion: { type: String, default: '', trim: true, maxlength: 80 },
    video: { type: videoSchema, default: () => ({}) },
    preguntas: { type: [preguntaSchema], default: [] },
    // Porcentaje de respuestas correctas para aprobar (100 = todas).
    minimo_aprobacion: { type: Number, min: 1, max: 100, default: 100 },
    publicado: { type: Boolean, default: false },
  },
  {
    collection: 'modulos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

// sparse: los módulos creados desde el panel no tienen slug.
moduloSchema.index({ slug: 1 }, { unique: true, sparse: true });
moduloSchema.index({ publicado: 1, orden: 1 });
moduloSchema.index({ curso: 1, orden: 1 });
moduloSchema.index({ 'video.bunny_id': 1 });

/** ¿El video del módulo se puede reproducir? */
export function videoListo(modulo) {
  const v = modulo?.video;
  if (!v) return false;
  if (v.proveedor === 'local') return Array.isArray(v.fuentes) && v.fuentes.length > 0;
  if (v.proveedor === 'bunny') return Boolean(v.bunny_id) && v.estado === 'listo';
  return false;
}

/**
 * Motivos por los que un módulo todavía no se puede publicar (vacío = se puede).
 * Las preguntas son opcionales: un módulo sin evaluación se aprueba al terminar de ver el video
 * (sirve cuando una misma evaluación cubre dos videos seguidos).
 */
export function faltantesParaPublicar(modulo) {
  const faltan = [];
  if (!videoListo(modulo)) faltan.push('un video listo para reproducir');
  return faltan;
}

/** Un módulo sin preguntas no tiene evaluación: se aprueba al ver el video. */
export const tieneEvaluacion = (modulo) => Boolean(modulo?.preguntas?.length);

export const Modulo = mongoose.models.Modulo ?? mongoose.model('Modulo', moduloSchema);
