import mongoose from 'mongoose';

/**
 * Ajustes del curso que el admin cambia desde el panel (un único documento, _id = 'curso').
 * Si todavía no existe, se usan los valores de las variables de entorno (CURSO_*).
 */
const ajustesSchema = new mongoose.Schema(
  {
    _id: { type: String },
    titulo: { type: String, required: true, trim: true, maxlength: 120 },
    precio: { type: Number, required: true, min: 0 },
    moneda: { type: String, enum: ['UYU', 'USD'], required: true },
    dias_acceso: { type: Number, required: true, min: 1, max: 3650 },
  },
  {
    collection: 'ajustes',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

export const AJUSTES_ID = 'curso';
export const Ajustes = mongoose.models.Ajustes ?? mongoose.model('Ajustes', ajustesSchema);
