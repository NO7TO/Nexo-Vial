// Reglas de acceso al curso. Son funciones puras (sin base de datos) para poder testearlas fácilmente.
import { daysUntil } from '../utils/dates.js';
import { isStaff } from '../models/User.js';

export const MOTIVO = Object.freeze({
  ACTIVO: 'acceso_activo',
  STAFF: 'staff',
  SIN_COMPRA: 'sin_compra',
  EXPIRADO: 'acceso_expirado',
  INACTIVO: 'usuario_inactivo',
});

/**
 * checkAccess: un alumno tiene acceso si compró el curso, la fecha actual es anterior a su
 * fecha_expiracion y su cuenta está activa. Instructores y administradores siempre tienen acceso.
 */
export function checkUserAccess(user, now = new Date()) {
  const rol = user.rol ?? 'alumno';
  const fecha = user.fecha_expiracion ? new Date(user.fecha_expiracion) : null;
  const vigente = Boolean(fecha) && now.getTime() < fecha.getTime();
  const base = {
    tiene_acceso: false,
    motivo: MOTIVO.ACTIVO,
    fecha_expiracion: fecha ? fecha.toISOString() : null,
    dias_restantes: vigente ? daysUntil(fecha, now) : 0,
    activo: Boolean(user.activo),
    rol,
    verificado_en: now.toISOString(),
  };

  if (isStaff(user)) return { ...base, tiene_acceso: true, motivo: MOTIVO.STAFF };
  if (!fecha) return { ...base, motivo: user.activo ? MOTIVO.SIN_COMPRA : MOTIVO.INACTIVO };
  // Primero el vencimiento: la tarea nocturna desactiva a los vencidos y el motivo útil es «expirado».
  if (!vigente) return { ...base, motivo: MOTIVO.EXPIRADO };
  if (!user.activo) return { ...base, motivo: MOTIVO.INACTIVO };
  return { ...base, tiene_acceso: true };
}
