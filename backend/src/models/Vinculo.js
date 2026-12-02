import mongoose from 'mongoose';

/**
 * Alumno de un instructor. `cursos` son los cursos en los que ese instructor lo anotó: el instructor
 * ve el avance del alumno solo en esos cursos (no en los que el alumno compró por su cuenta).
 */
const vinculoSchema = new mongoose.Schema(
  {
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    alumno: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    cursos: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Curso' }], default: [] },
  },
  {
    collection: 'vinculos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

vinculoSchema.index({ instructor: 1, alumno: 1 }, { unique: true });
vinculoSchema.index({ alumno: 1 });

export const Vinculo = mongoose.models.Vinculo ?? mongoose.model('Vinculo', vinculoSchema);
