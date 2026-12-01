// Marca local (no es un token) que indica que probablemente hay una sesión abierta.
// Sirve para no consultar /api/auth/me en cada visita anónima a la landing.
const KEY = 'nexovial:sesion';

export function hasSessionHint() {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionHint(active) {
  try {
    if (active) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Navegación privada o almacenamiento bloqueado: no pasa nada, solo se pierde la optimización.
  }
}
