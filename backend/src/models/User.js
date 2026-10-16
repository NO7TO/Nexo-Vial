import mongoose from 'mongoose';
import { addDays } from '../utils/dates.js';

export const DEFAULT_ACCESS_DAYS = 90;

function accessDaysFromEnv() {
  const n = Number.parseInt(process.env.ACCESS_DAYS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_ACCESS_DAYS;
}

const userSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // Nunca se devuelve en consultas salvo que se pida explícitamente con select('+password_hash').
    password_hash: { type: String, select: false },
    google_id: { type: String, unique: true, sparse: true },
    proveedores: { type: [{ type: String, enum: ['local', 'google'] }], default: [] },
    rol: { type: String, enum: ['usuario', 'admin'], default: 'usuario' },

    // Acceso temporal: al crear el usuario vence en 90 días (ACCESS_DAYS).
    // Los servicios lo fijan explícitamente; este default cubre cualquier otro alta.
    fecha_expiracion: {
      type: Date,
      required: true,
      default: () => addDays(new Date(), accessDaysFromEnv()),
    },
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
