import { User, Permission } from '../models/index.js';
import { addDays } from '../utils/dates.js';

/**
 * Tarea nocturna: desactiva (activo=false) a los usuarios cuya fecha_expiracion ya pasó.
 * Es idempotente: ejecutarla dos veces no cambia el resultado.
 *
 * Opcional (RGPD, limitación del plazo de conservación): con purgeAfterDays > 0 elimina
 * las cuentas que llevan más de ese número de días vencidas.
 */
export async function deactivateExpiredUsers({ now = new Date(), purgeAfterDays = 0 } = {}) {
  const result = await User.updateMany(
    { activo: true, rol: { $ne: 'admin' }, fecha_expiracion: { $lte: now } },
    { $set: { activo: false, fecha_desactivacion: now } },
  );

  let eliminados = 0;
  if (purgeAfterDays > 0) {
    const limite = addDays(now, -purgeAfterDays);
    const ids = await User.find({ activo: false, rol: { $ne: 'admin' }, fecha_expiracion: { $lte: limite } }).distinct('_id');
    if (ids.length > 0) {
      await Permission.deleteMany({ usuario: { $in: ids } });
      eliminados = (await User.deleteMany({ _id: { $in: ids } })).deletedCount;
    }
  }

  return { desactivados: result.modifiedCount, eliminados, ejecutado_en: now.toISOString() };
}
