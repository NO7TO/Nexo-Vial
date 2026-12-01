import mongoose from 'mongoose';

export const DEFAULT_ACCESS_DAYS = 90;

/**
 * Roles:
 * - alumno: compra el curso y lo cursa en orden.
 * - instructor: gestiona módulos, videos y preguntas, y ve el avance de los alumnos.
 * - admin: todo lo anterior, más usuarios, roles, pagos y ajustes del curso.
 */
export const ROLES = Object.freeze(['alumno', 'instructor', 'admin']);
export const STAFF_ROLES = Object.freeze(['instructor', 'admin']);

export const isStaff = (user) => STAFF_ROLES.includes(user?.rol);

const userSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // Nunca se devuelve en consultas salvo que se pida explícitamente con select('+password_hash').
    password_hash: { type: String, select: false },
    google_id: { type: String, unique: true, sparse: true },
    proveedores: { type: [{ type: String, enum: ['local', 'google'] }], default: [] },
    rol: { type: String, enum: ROLES, default: 'alumno' },

    // Acceso al curso: null hasta la primera compra; cada pago aprobado lo extiende
    // los días configurados. checkAccess compara la fecha actual con este valor.
    fecha_expiracion: { type: Date, default: null },
    // Lo pone en false la tarea nocturna cuando la fecha de expiración ya pasó.
    activo: { type: Boolean, default: true },
    fecha_desactivacion: { type: Date, default: null },

    ultimo_login: { type: Date, default: null },
    privacidad: {
      version: { type: String },
      aceptada_en: { type: Date },
    },
  },
  {
    collection: 'usuarios',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

// Usado por la tarea nocturna para encontrar usuarios vencidos.
userSchema.index({ activo: 1, fecha_expiracion: 1 });
userSchema.index({ rol: 1, creado_en: -1 });

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this.id,
    nombre: this.nombre,
    email: this.email,
    rol: this.rol,
    proveedores: this.proveedores,
    fecha_expiracion: this.fecha_expiracion,
    activo: this.activo,
    creado_en: this.creado_en,
  };
};

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
