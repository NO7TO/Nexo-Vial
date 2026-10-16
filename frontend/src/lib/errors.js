// Mensajes para los códigos de error que el backend agrega en la URL al volver de Google.
export const GOOGLE_ERRORS = {
  google: 'No pudimos iniciar sesión con Google. Intentá de nuevo.',
  google_cancelado: 'Se canceló el ingreso con Google o la solicitud venció. Intentá de nuevo.',
  google_email: 'Ya existe una cuenta con ese email. Ingresá con tu email y contraseña.',
  google_no_disponible: 'El ingreso con Google todavía no está habilitado. Usá tu email y contraseña.',
};

/** Convierte { campo: [mensajes] } del backend en { campo: 'mensaje' }. */
export function fieldErrors(error) {
  if (!error?.campos) return {};
  return Object.fromEntries(Object.entries(error.campos).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)]));
}
