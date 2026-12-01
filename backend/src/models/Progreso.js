import mongoose from 'mongoose';

export const MAX_INTENTOS_GUARDADOS = 30;

const respuestaSchema = new mongoose.Schema(
  {
    pregunta: { type: mongoose.Schema.Types.ObjectId, required: true },
    opcion: { type: mongoose.Schema.Types.ObjectId, default: null },
    correcta: { type: Boolean, default: false },
  },
  { _id: false },
);

const intentoSchema = new mongoose.Schema(
  {
    fecha: { type: Date, required: true },
    aciertos: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    porcentaje: { type: Number, required: true, min: 0, max: 100 },
    aprobado: { type: Boolean, required: true },
    respuestas: { type: [respuestaSchema], default: [] },
  },
  { _id: false },
);

/** Avance de un alumno en un módulo: cuánto vio del video y sus intentos de evaluación. */
const progresoSchema = new mongoose.Schema(
  {
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    modulo: { type: mongoose.Schema.Types.ObjectId, ref: 'Modulo', required: true },
    video: {
      // Punto más lejano alcanzado (segundos), validado contra el tiempo real transcurrido.
      posicion_max: { type: Number, default: 0, min: 0 },
      duracion: { type: Number, default: 0, min: 0 },
      ultima_actualizacion: { type: Date, default: null },
      visto_en: { type: Date, default: null },
    },
    intentos: { type: [intentoSchema], default: [] },
    aprobado_en: { type: Date, default: null },
  },
  {
    collection: 'progresos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

progresoSchema.index({ usuario: 1, modulo: 1 }, { unique: true });
progresoSchema.index({ modulo: 1, aprobado_en: 1 });

export const Progreso = mongoose.models.Progreso ?? mongoose.model('Progreso', progresoSchema);
