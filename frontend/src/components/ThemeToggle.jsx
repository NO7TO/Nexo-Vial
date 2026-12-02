import { Icon } from './Icon.jsx';
import { elegirTema, useTema } from '../lib/tema.js';

/** Interruptor de modo oscuro (arriba a la derecha del encabezado). */
export function ThemeToggle() {
  const oscuro = useTema() === 'oscuro';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={oscuro}
      className="theme-toggle"
      onClick={() => elegirTema(oscuro ? 'claro' : 'oscuro')}
      title={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
    >
      <span className="sr-only">Modo oscuro</span>
      <span className="theme-toggle__track" aria-hidden="true">
        <span className="theme-toggle__thumb">
          <Icon name={oscuro ? 'moon' : 'sun'} size={15} />
        </span>
      </span>
    </button>
  );
}
