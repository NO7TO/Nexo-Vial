import mongoose from 'mongoose';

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

const videoSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    titulo: { type: String, required: true, trim: true, maxlength: 140 },
    descripcion: { type: String, default: '', maxlength: 2000 },
    modulo: { type: String, default: '', maxlength: 80 },
    orden: { type: Number, default: 0 },
    duracion_segundos: { type: Number, default: 0, min: 0 },
    // Nombre de archivo en media/thumbs o URL absoluta (https://...).
    miniatura: { type: String, default: '' },
    fuentes: {
      type: [fuenteSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'El video necesita al menos una fuente.' },
    },
    // general: lo ve cualquier usuario con acceso vigente.
    // restringido: además requiere un Permission para ese usuario y video.
    acceso: { type: String, enum: ['general', 'restringido'], default: 'general' },
    publicado: { type: Boolean, default: true },
  },
  {
    collection: 'videos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

videoSchema.index({ publicado: 1, orden: 1 });

export const Video = mongoose.models.Video ?? mongoose.model('Video', videoSchema);
