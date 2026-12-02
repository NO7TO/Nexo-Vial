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

/** Valida una contraseña nueva igual que el servidor: 8 caracteres como mínimo y 72 bytes como máximo (límite de bcrypt). */
export function errorContrasena(password) {
  if (password.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (new TextEncoder().encode(password).length > 72) return 'La contraseña es demasiado larga (máximo 72 caracteres).';
  return null;
}

/** Errores de los campos «contraseña nueva» y «repetila» (claves `nueva` y `repetida`). */
export function erroresContrasenaNueva(nueva, repetida) {
  const error = errorContrasena(nueva);
  if (error) return { nueva: error };
  if (nueva !== repetida) return { repetida: 'Las dos contraseñas no coinciden.' };
  return {};
}
