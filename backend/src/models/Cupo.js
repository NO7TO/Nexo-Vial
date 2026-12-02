import mongoose from 'mongoose';

export const CUPO_ESTADOS = Object.freeze(['disponible', 'asignado', 'anulado']);

/**
 * Un acceso a un curso que compró un instructor para uno de sus alumnos. Se crea al aprobarse el pago
 * (o lo agrega un admin, por ejemplo con una transferencia) y queda «disponible» hasta que el
 * instructor anota a un alumno: entonces se «asigna» y le da los días de acceso guardados acá.
 * Si el pago se reembolsa, sus cupos se «anulan» (y a los asignados se les descuentan los días).
 */
const cupoSchema = new mongoose.Schema(
  {
    // null si el instructor eliminó su cuenta (el alumno conserva su acceso).
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    curso: { type: mongoose.Schema.Types.ObjectId, ref: 'Curso', required: true },
    dias_acceso: { type: Number, required: true, min: 1 },
    origen: { type: String, enum: ['compra', 'admin'], required: true },
    pago: { type: mongoose.Schema.Types.ObjectId, ref: 'Pago', default: null },
    estado: { type: String, enum: CUPO_ESTADOS, default: 'disponible' },
    alumno: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    asignado_en: { type: Date, default: null },
    acceso_hasta: { type: Date, default: null },
    anulado_en: { type: Date, default: null },
  },
  {
    collection: 'cupos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

cupoSchema.index({ instructor: 1, curso: 1, estado: 1, creado_en: 1 });
cupoSchema.index({ pago: 1 });
cupoSchema.index({ alumno: 1 });

export const Cupo = mongoose.models.Cupo ?? mongoose.model('Cupo', cupoSchema);
