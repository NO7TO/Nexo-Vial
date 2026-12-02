import mongoose from 'mongoose';

/**
 * Un curso: se vende por separado (precio, moneda y días de acceso propios) y tiene sus
 * propios módulos. Con `gratis`, cualquier persona registrada lo puede cursar sin pagar.
 */
const cursoSchema = new mongoose.Schema(
  {
    // Para las direcciones públicas: /cursos/<slug>
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 80, match: /^[a-z0-9-]+$/ },
    titulo: { type: String, required: true, trim: true, maxlength: 140 },
    descripcion: { type: String, default: '', trim: true, maxlength: 2000 },
    gratis: { type: Boolean, default: false },
    // 0 = precio sin definir (todavía no se puede comprar), salvo que sea gratis.
    precio: { type: Number, default: 0, min: 0 },
    moneda: { type: String, enum: ['UYU', 'USD'], default: 'UYU' },
    dias_acceso: { type: Number, default: 90, min: 1, max: 3650 },
    publicado: { type: Boolean, default: false },
    orden: { type: Number, default: 1, min: 1 },
  },
  {
    collection: 'cursos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

cursoSchema.index({ publicado: 1, orden: 1 });

export const sePuedeComprar = (curso) => Boolean(curso && !curso.gratis && curso.precio > 0);

export const Curso = mongoose.models.Curso ?? mongoose.model('Curso', cursoSchema);
