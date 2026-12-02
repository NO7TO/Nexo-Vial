// Tema claro u oscuro. /tema.js (en el <head>) ya puso data-tema en <html> antes de pintar;
// acá se lee, se cambia con el interruptor y se guarda la elección en este navegador.
import { useSyncExternalStore } from 'react';

const CLAVE = 'nexovial_tema';
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const oyentes = new Set();

const delSistema = () => (media?.matches ? 'oscuro' : 'claro');

function guardado() {
  try {
    const t = localStorage.getItem(CLAVE);
    return t === 'oscuro' || t === 'claro' ? t : null;
  } catch {
    return null;
  }
}

export function temaActual() {
  return typeof document !== 'undefined' && document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro';
}

function aplicar(tema) {
  const html = document.documentElement;
  html.dataset.tema = tema;
  html.style.colorScheme = tema === 'oscuro' ? 'dark' : 'light';
  oyentes.forEach((f) => f());
}

/** Cambia el tema. Si coincide con el del sistema no se guarda: así vuelve a seguir al sistema. */
export function elegirTema(tema) {
  try {
    if (tema === delSistema()) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, tema);
  } catch {
    // Sin almacenamiento (modo privado estricto): el cambio vale hasta recargar.
  }
  aplicar(tema);
}

// Sin una elección guardada, sigue los cambios del sistema (por ejemplo, el modo oscuro automático de noche).
media?.addEventListener?.('change', () => {
  if (!guardado()) aplicar(delSistema());
});

function suscribir(f) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function useTema() {
  return useSyncExternalStore(suscribir, temaActual, () => 'claro');
}
