import { Icon } from './Icon.jsx';
import { SITE } from '../config/site.js';
import '../styles/auth.css';

const BENEFICIOS = [
  { icon: 'clock', texto: `${SITE.diasDeAcceso} días de acceso a la serie de videos` },
  { icon: 'devices', texto: 'Mirá los videos en computadora, tablet o celular' },
  { icon: 'shield', texto: 'Contenido de manejo preventivo de SACSEVI' },
];

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth">
      <div className="container auth__grid">
        <aside className="auth__aside" aria-hidden="true">
          <p className="auth__quote">«La previsión es la habilidad de anticipar.»</p>
          <ul className="auth__benefits">
            {BENEFICIOS.map((b) => (
              <li key={b.texto}>
                <Icon name={b.icon} /> {b.texto}
              </li>
            ))}
          </ul>
        </aside>
        <div className="auth__card">
          <h1 className="auth__title">{title}</h1>
          {subtitle ? <p className="auth__subtitle">{subtitle}</p> : null}
          {children}
          {footer ? <div className="auth__footer">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}
