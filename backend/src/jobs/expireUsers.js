import { Acceso, User, Progreso, Pago } from '../models/index.js';
import { addDays } from '../utils/dates.js';
import { limpiarInstructoresDe } from '../services/instructor.service.js';

/**
 * Tarea nocturna. Los accesos a cada curso vencen solos (la fecha se compara en cada pedido), así
 * que la tarea solo informa cuántos vencieron en las últimas 24 horas.
 *
 * Opcional (RGPD, limitación del plazo de conservación): con purgeAfterDays > 0 elimina las cuentas
 * de alumnos que compraron algún curso, cuyos accesos vencieron todos hace más de ese número de días
 * y que tampoco ingresaron desde entonces. Los pagos se conservan sin datos personales. Es idempotente.
 */
export async function processExpiredAccess({ now = new Date(), purgeAfterDays = 0 } = {}) {
  const vencidos = await Acceso.countDocuments({ fecha_expiracion: { $gt: addDays(now, -1), $lte: now } });

  let eliminados = 0;
  if (purgeAfterDays > 0) {
    const limite = addDays(now, -purgeAfterDays);
    const [conAcceso, conAccesoReciente] = await Promise.all([
      Acceso.distinct('usuario'),
      Acceso.distinct('usuario', { fecha_expiracion: { $gt: limite } }),
    ]);
    const recientes = new Set(conAccesoReciente.map(String));
    const candidatos = conAcceso.filter((id) => !recientes.has(String(id)));
    const ids = await User.find({
      _id: { $in: candidatos },
      rol: 'alumno',
      $or: [{ ultimo_login: null }, { ultimo_login: { $lte: limite } }],
    }).distinct('_id');
    if (ids.length > 0) {
      await Progreso.deleteMany({ usuario: { $in: ids } });
      await Acceso.deleteMany({ usuario: { $in: ids } });
      await limpiarInstructoresDe(ids);
      await Pago.updateMany({ usuario: { $in: ids } }, { $set: { usuario: null, email: null } });
      eliminados = (await User.deleteMany({ _id: { $in: ids } })).deletedCount;
    }
  }

  return { vencidos, eliminados, ejecutado_en: now.toISOString() };
}
