import mongoose from 'mongoose';

// Permiso explícito de un usuario sobre un video "restringido"
// (por ejemplo, un módulo exclusivo para el personal de una organización).
const permissionSchema = new mongoose.Schema(
  {
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    video: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
    // Opcional: si se define, el permiso deja de valer en esa fecha
    // (además del vencimiento general del usuario).
    expira_en: { type: Date, default: null },
    nota: { type: String, default: '', maxlength: 300 },
  },
  {
    collection: 'permisos',
    timestamps: { createdAt: 'otorgado_en', updatedAt: 'actualizado_en' },
  },
);

permissionSchema.index({ usuario: 1, video: 1 }, { unique: true });

export const Permission = mongoose.models.Permission ?? mongoose.model('Permission', permissionSchema);
