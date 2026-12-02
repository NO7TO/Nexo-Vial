import mongoose from 'mongoose';

export const PAGO_ESTADOS = Object.freeze(['pendiente', 'en_proceso', 'aprobado', 'rechazado', 'cancelado', 'reembolsado']);

/**
 * Compra de un curso. Se crea al iniciar el checkout (pendiente) y se actualiza con lo que
 * informa Mercado Pago (webhook o confirmación al volver al sitio).
 */
const pagoSchema = new mongoose.Schema(
  {
    // null si la persona eliminó su cuenta: el registro del cobro se conserva sin datos personales.
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    email: { type: String, default: null, lowercase: true, trim: true },
    curso: { type: mongoose.Schema.Types.ObjectId, ref: 'Curso', default: null },
    proveedor: { type: String, enum: ['mercadopago'], default: 'mercadopago' },
    estado: { type: String, enum: PAGO_ESTADOS, default: 'pendiente' },
    estado_detalle: { type: String, default: '' },

    concepto: { type: String, required: true, maxlength: 200 },
    monto: { type: Number, required: true, min: 0 },
    moneda: { type: String, enum: ['UYU', 'USD'], required: true },
    dias_acceso: { type: Number, required: true, min: 1 },

    preference_id: { type: String, default: null },
    // Sin valor por defecto: el índice único es sparse y no admitiría varios null.
    payment_id: { type: String },
    metodo: { type: String, default: '' },
    monto_cobrado: { type: Number, default: null },

    acceso_otorgado_en: { type: Date, default: null },
    acceso_hasta: { type: Date, default: null },
    acceso_revocado_en: { type: Date, default: null },
  },
  {
    collection: 'pagos',
    timestamps: { createdAt: 'creado_en', updatedAt: 'actualizado_en' },
  },
);

pagoSchema.index({ usuario: 1, creado_en: -1 });
pagoSchema.index({ payment_id: 1 }, { unique: true, sparse: true });
pagoSchema.index({ estado: 1, creado_en: -1 });

export const Pago = mongoose.models.Pago ?? mongoose.model('Pago', pagoSchema);
