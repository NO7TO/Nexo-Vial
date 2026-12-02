import mongoose from 'mongoose';

/**
 * Acceso de una persona a un curso: vence en `fecha_expiracion`. Cada pago aprobado (o cupo que le
 * asigna un instructor) lo extiende los días del curso; un admin también lo puede dar o quitar.
 */
const accesoSchema = new mongoose.Schema(
  {
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    curso: { type: mongoose.Schema.Types.ObjectId, ref: 'Curso', required: true },
    fecha_expiracion: { type: Date, required: true },
    origen: { type: String, enum: ['pago', 'instructor', 'manual', 'migracion'], default: 'manual' },
  },
  {
    collection: 'accesos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

accesoSchema.index({ usuario: 1, curso: 1 }, { unique: true });
accesoSchema.index({ curso: 1, fecha_expiracion: 1 });

export const Acceso = mongoose.models.Acceso ?? mongoose.model('Acceso', accesoSchema);
