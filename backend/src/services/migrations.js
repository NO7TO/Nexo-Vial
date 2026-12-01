import { User } from '../models/index.js';

/**
 * Ajustes de datos de versiones anteriores. Se ejecutan al iniciar la API y son idempotentes.
 * - Versión SACSEVI → Nexo Vial: el rol "usuario" pasa a llamarse "alumno".
 */
export async function runMigrations(logger) {
  const roles = await User.updateMany({ rol: 'usuario' }, { $set: { rol: 'alumno' } });
  if (roles.modifiedCount) logger?.info(`Migración: ${roles.modifiedCount} usuarios pasaron del rol "usuario" a "alumno".`);
}
