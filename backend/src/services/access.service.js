// Reglas de acceso a los cursos. Son funciones puras (sin base de datos) para poder testearlas fácilmente.
import { daysUntil } from '../utils/dates.js';
import { isStaff } from '../models/User.js';

export const MOTIVO = Object.freeze({
  ACTIVO: 'acceso_activo',
  GRATIS: 'curso_gratis',
  STAFF: 'staff',
  SIN_COMPRA: 'sin_compra',
  EXPIRADO: 'acceso_expirado',
  INACTIVO: 'usuario_inactivo',
});

/**
 * checkAccess por curso: una persona puede cursar si su cuenta está activa y además
 * - es del equipo de Nexo Vial (editor o admin), o
 * - el curso es gratis, o
 * - tiene un acceso a ese curso que todavía no venció (fecha actual < fecha_expiracion).
 * `acceso` es el documento Acceso de ese usuario y curso (o null si nunca lo compró).
 */
export function checkCourseAccess(user, curso, acceso, now = new Date()) {
  const fecha = acceso?.fecha_expiracion ? new Date(acceso.fecha_expiracion) : null;
  const vigente = Boolean(fecha) && now.getTime() < fecha.getTime();
  const base = {
    tiene_acceso: false,
    motivo: MOTIVO.ACTIVO,
    fecha_expiracion: fecha ? fecha.toISOString() : null,
    dias_restantes: vigente ? daysUntil(fecha, now) : 0,
    activo: Boolean(user.activo),
    rol: user.rol ?? 'alumno',
    gratis: Boolean(curso?.gratis),
    verificado_en: now.toISOString(),
  };

  if (isStaff(user)) return { ...base, tiene_acceso: true, motivo: MOTIVO.STAFF };
  if (!user.activo) return { ...base, motivo: MOTIVO.INACTIVO };
  if (curso?.gratis) return { ...base, tiene_acceso: true, motivo: MOTIVO.GRATIS };
  if (!fecha) return { ...base, motivo: MOTIVO.SIN_COMPRA };
  if (!vigente) return { ...base, motivo: MOTIVO.EXPIRADO };
  return { ...base, tiene_acceso: true };
}

/** Estado de la cuenta (independiente de los cursos): lo que muestra el menú y Mi cuenta. */
export function accountStatus(user) {
  return { rol: user.rol ?? 'alumno', activo: Boolean(user.activo), staff: isStaff(user) };
}
