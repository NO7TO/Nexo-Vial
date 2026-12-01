import { User, Progreso, Pago } from '../models/index.js';
import { addDays } from '../utils/dates.js';

/**
 * Tarea nocturna: desactiva (activo=false) a los alumnos cuya fecha_expiracion ya pasó.
 * Instructores y administradores no vencen. Es idempotente: ejecutarla dos veces no cambia el resultado.
 *
 * Opcional (RGPD, limitación del plazo de conservación): con purgeAfterDays > 0 elimina
 * las cuentas que llevan más de ese número de días vencidas. Los pagos se conservan sin datos personales.
 */
export async function deactivateExpiredUsers({ now = new Date(), purgeAfterDays = 0 } = {}) {
  const result = await User.updateMany(
    { activo: true, rol: 'alumno', fecha_expiracion: { $lte: now } },
    { $set: { activo: false, fecha_desactivacion: now } },
  );

  let eliminados = 0;
  if (purgeAfterDays > 0) {
    const limite = addDays(now, -purgeAfterDays);
    const ids = await User.find({ activo: false, rol: 'alumno', fecha_expiracion: { $lte: limite } }).distinct('_id');
    if (ids.length > 0) {
      await Progreso.deleteMany({ usuario: { $in: ids } });
      await Pago.updateMany({ usuario: { $in: ids } }, { $set: { usuario: null, email: null } });
      eliminados = (await User.deleteMany({ _id: { $in: ids } })).deletedCount;
    }
  }

  return { desactivados: result.modifiedCount, eliminados, ejecutado_en: now.toISOString() };
}
