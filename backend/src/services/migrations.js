import mongoose from 'mongoose';
import { Acceso, Curso, Modulo, Pago, User } from '../models/index.js';
import { ensureDefaultCourse } from './cursos.service.js';

/**
 * El rol «instructor» de antes (equipo que edita módulos y videos) pasa a llamarse «editor», y
 * «instructor» queda para las escuelas e instructores de manejo que compran accesos para sus alumnos.
 * Se aplica una sola vez: la marca en `migraciones` evita convertir después a los instructores nuevos.
 */
async function migrarRolEditor(logger) {
  const migraciones = mongoose.connection.collection('migraciones');
  try {
    await migraciones.insertOne({ _id: 'rol-editor', aplicada_en: new Date() });
  } catch (err) {
    // Ya se aplicó (o la está aplicando otra instancia de la API en este momento).
    if (err?.code === 11000) return;
    throw err;
  }
  const r = await User.updateMany({ rol: 'instructor' }, { $set: { rol: 'editor' } });
  if (r.modifiedCount) logger?.info(`Migración: ${r.modifiedCount} usuarios pasaron del rol "instructor" a "editor".`);
}

/**
 * Ajustes de datos de versiones anteriores. Se ejecutan al iniciar la API y son idempotentes.
 * - SACSEVI → Nexo Vial: el rol "usuario" pasa a llamarse "alumno".
 * - Instructores que compran para sus alumnos: el rol "instructor" de antes pasa a "editor".
 * - Un curso → varios cursos: los módulos y pagos sin curso pasan al curso por defecto, y el
 *   vencimiento que estaba en cada usuario pasa a un Acceso a ese curso.
 */
export async function runMigrations({ config, logger } = {}) {
  const roles = await User.updateMany({ rol: 'usuario' }, { $set: { rol: 'alumno' } });
  if (roles.modifiedCount) logger?.info(`Migración: ${roles.modifiedCount} usuarios pasaron del rol "usuario" a "alumno".`);
  await migrarRolEditor(logger);

  const sinCurso = { $or: [{ curso: null }, { curso: { $exists: false } }] };
  const pendientes = await Promise.all([Modulo.exists(sinCurso), Pago.exists(sinCurso), User.exists({ fecha_expiracion: { $ne: null } })]);
  if (!pendientes.some(Boolean) || !config) return;

  const hayCursos = (await Curso.countDocuments({})) > 0;
  const curso = await ensureDefaultCourse(config);
  if (!hayCursos) logger?.info(`Migración: se creó el curso «${curso.titulo}» con los datos del curso anterior.`);

  const modulos = await Modulo.updateMany(sinCurso, { $set: { curso: curso._id } });
  const pagos = await Pago.updateMany(sinCurso, { $set: { curso: curso._id } });

  const usuarios = await User.find({ fecha_expiracion: { $ne: null } });
  let accesos = 0;
  for (const u of usuarios) {
    // Upsert: si otra instancia de la API migra al mismo tiempo, no se duplica (índice único usuario + curso).
    try {
      const r = await Acceso.updateOne(
        { usuario: u._id, curso: curso._id },
        { $setOnInsert: { fecha_expiracion: u.fecha_expiracion, origen: 'migracion' } },
        { upsert: true },
      );
      accesos += r.upsertedCount ?? 0;
    } catch (err) {
      // Dos upserts simultáneos: el otro ya lo creó, que es lo que se quería.
      if (err?.code !== 11000) throw err;
    }
    // Antes el vencimiento desactivaba la cuenta; ahora vence solo el acceso a cada curso.
    const desactivadaPorVencer = u.rol === 'alumno' && !u.activo && u.fecha_desactivacion && u.fecha_expiracion <= u.fecha_desactivacion;
    await User.updateOne(
      { _id: u._id },
      { $set: { fecha_expiracion: null, ...(desactivadaPorVencer ? { activo: true, fecha_desactivacion: null } : {}) } },
    );
  }
  logger?.info('Migración a varios cursos', {
    curso: curso.slug,
    modulos: modulos.modifiedCount,
    pagos: pagos.modifiedCount,
    accesos,
  });
}
