import { Icon } from './Icon.jsx';
import { LogoMark } from './Logo.jsx';
import { SITE } from '../config/site.js';
import { useCurso } from '../hooks/useCurso.js';
import '../styles/auth.css';

export function AuthLayout({ title, subtitle, children, footer }) {
  const { data } = useCurso();
  const modulos = data?.modulos?.length;
  const beneficios = [
    { icon: 'play', texto: modulos ? `${modulos} módulos en video, a tu ritmo` : 'Módulos en video, a tu ritmo' },
    { icon: 'check', texto: 'Una evaluación al final de cada módulo' },
    { icon: 'devices', texto: 'En computadora, tablet o celular' },
  ];
  return (
    <div className="auth">
      <div className="container auth__grid">
        <aside className="auth__aside" aria-hidden="true">
          <LogoMark size={64} className="auth__mark" />
          <p className="auth__quote">{SITE.eslogan}.</p>
          <ul className="auth__benefits">
            {beneficios.map((b) => (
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
