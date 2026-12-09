import { Acceso, Pago, Progreso, User } from '../models/index.js';
import { limpiarInstructoresDe } from './instructor.service.js';

/**
 * Elimina cuentas con sus datos personales (derecho de supresión): avance, accesos a los cursos,
 * vínculos con instructores y cupos sin usar. Los cobros se conservan (obligación contable) pero sin
 * datos personales, y si un instructor había anotado a la persona al comprar cupos, se la quita de la
 * lista de ese pago. Lo usan la baja desde Mi cuenta, la baja desde el panel y la purga de cuentas
 * inactivas. Devuelve cuántas cuentas se eliminaron.
 */
export async function eliminarCuentas(ids) {
  if (!ids?.length) return 0;
  const emails = await User.find({ _id: { $in: ids } }).distinct('email');
  await Progreso.deleteMany({ usuario: { $in: ids } });
  await Acceso.deleteMany({ usuario: { $in: ids } });
  await limpiarInstructoresDe(ids);
  await Pago.updateMany({ usuario: { $in: ids } }, { $set: { usuario: null, email: null } });
  if (emails.length > 0) {
    // Se reescribe la lista en lugar de usar $pull con condición, que FerretDB (la base de los tests) no soporta.
    const quitar = new Set(emails);
    const pagos = await Pago.find({ 'alumnos.email': { $in: emails } }, { alumnos: 1 }).lean();
    for (const p of pagos) {
      await Pago.updateOne({ _id: p._id }, { $set: { alumnos: p.alumnos.filter((a) => !quitar.has(a.email)) } });
    }
  }
  return (await User.deleteMany({ _id: { $in: ids } })).deletedCount;
}
