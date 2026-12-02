import mongoose from 'mongoose';

export const DEFAULT_ACCESS_DAYS = 90;

/**
 * Roles:
 * - alumno: cursa los cursos que compró o que le dio un instructor.
 * - instructor: escuela o instructor de manejo (cliente). Compra accesos para sus alumnos, los anota
 *   y ve el avance de ellos en esos cursos. No edita el contenido ni ve los cursos sin comprarlos.
 * - editor: equipo de Nexo Vial; gestiona módulos, videos y preguntas, y ve el avance de todos.
 *   (Hasta diciembre de 2026 este rol se llamaba «instructor»: ver migrations.js.)
 * - admin: todo lo anterior, más cursos, usuarios, roles, cupos y pagos.
 */
export const ROLES = Object.freeze(['alumno', 'instructor', 'editor', 'admin']);
export const STAFF_ROLES = Object.freeze(['editor', 'admin']);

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

    // Versión anterior (un solo curso): la migración lo pasa a un Acceso y lo borra.
    fecha_expiracion: { type: Date, default: null },
    // Cuenta habilitada. La desactiva un admin (el vencimiento de cada curso va en Acceso).
    activo: { type: Boolean, default: true },
    fecha_desactivacion: { type: Date, default: null },

    ultimo_login: { type: Date, default: null },
    // Cuenta creada por un instructor al anotar a un alumno: espera que la persona elija su
    // contraseña con el enlace de la invitación (o que entre con Google).
    pendiente_activacion: { type: Boolean, default: false },
    // Sube al cambiar la contraseña: invalida las sesiones abiertas (cada sesión lleva su versión).
    sesion_version: { type: Number, default: 0 },
    // Enlace para restablecer la contraseña: se guarda solo el hash del token (un solo uso, vence).
    reset: {
      hash: { type: String, select: false },
      expira: { type: Date },
      pedido_en: { type: Date },
    },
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

userSchema.index({ rol: 1, creado_en: -1 });
userSchema.index({ 'reset.hash': 1 }, { sparse: true });

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this.id,
    nombre: this.nombre,
    email: this.email,
    rol: this.rol,
    proveedores: this.proveedores,
    activo: this.activo,
    creado_en: this.creado_en,
  };
};

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
