// Reglas de acceso temporal. Son funciones puras (sin base de datos) para poder testearlas fácilmente.
import { daysUntil } from '../utils/dates.js';

export const MOTIVO = Object.freeze({
  ACTIVO: 'acceso_activo',
  EXPIRADO: 'acceso_expirado',
  INACTIVO: 'usuario_inactivo',
  PERMISO_REQUERIDO: 'permiso_requerido',
  PERMISO_VENCIDO: 'permiso_vencido',
});

/**
 * checkAccess: el usuario tiene acceso si la fecha actual es anterior a su fecha_expiracion
 * y su cuenta está activa. Los administradores no vencen.
 */
export function checkUserAccess(user, now = new Date()) {
  const fechaExpiracion = new Date(user.fecha_expiracion);
  const vigente = now.getTime() < fechaExpiracion.getTime();
  const base = {
    tiene_acceso: false,
    motivo: MOTIVO.ACTIVO,
    fecha_expiracion: fechaExpiracion.toISOString(),
    dias_restantes: vigente ? daysUntil(fechaExpiracion, now) : 0,
    activo: Boolean(user.activo),
    rol: user.rol ?? 'usuario',
    verificado_en: now.toISOString(),
  };

  if (user.rol === 'admin') return { ...base, tiene_acceso: true };
  if (!vigente) return { ...base, motivo: MOTIVO.EXPIRADO };
  if (!user.activo) return { ...base, motivo: MOTIVO.INACTIVO };
  return { ...base, tiene_acceso: true };
}

/** Acceso a un video puntual: acceso general vigente + permiso explícito si el video es restringido. */
export function checkVideoAccess({ user, video, permiso = null, now = new Date() }) {
  const acceso = checkUserAccess(user, now);
  const result = { video_id: String(video._id ?? video.id), ...acceso };

  if (!acceso.tiene_acceso || acceso.rol === 'admin' || video.acceso !== 'restringido') return result;

  if (!permiso) return { ...result, tiene_acceso: false, motivo: MOTIVO.PERMISO_REQUERIDO };
  if (permiso.expira_en && now.getTime() >= new Date(permiso.expira_en).getTime()) {
    return { ...result, tiene_acceso: false, motivo: MOTIVO.PERMISO_VENCIDO };
  }
  return result;
}
