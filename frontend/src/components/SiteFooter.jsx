import { Link } from 'react-router';
import { Logo } from './Logo.jsx';
import { SITE } from '../config/site.js';

const REDES = [
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['linkedin', 'LinkedIn'],
  ['youtube', 'YouTube'],
];

export function SiteFooter() {
  const redes = REDES.filter(([key]) => SITE.redes[key]);
  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <div className="site-footer__brand">
          <Logo variant="white" />
          <p>{SITE.bajada}. Formación y actualización para instructores de manejo y escuelas de conducir.</p>
          <p className="site-footer__tagline">{SITE.eslogan}</p>
        </div>
        <nav aria-label="Enlaces del pie" className="site-footer__nav">
          <Link to="/#nosotros">Nosotros</Link>
          <Link to="/#cursos">Cursos</Link>
          <Link to="/#preguntas">Preguntas</Link>
          <Link to="/#contacto">Contacto</Link>
          <Link to="/ingresar">Ingresar</Link>
          <Link to="/privacidad">Política de privacidad</Link>
        </nav>
        {redes.length ? (
          <ul className="site-footer__social" aria-label="Redes sociales">
            {redes.map(([key, label]) => (
              <li key={key}>
                <a href={SITE.redes[key]} target="_blank" rel="noopener noreferrer">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="container">
        <div className="site-footer__legal">
          <p>
            © {new Date().getFullYear()} {SITE.nombreCorto}. Todos los derechos reservados.
          </p>
          <p>
            <Link to="/privacidad">Privacidad y cookies</Link> · Solo usamos cookies técnicas necesarias.
          </p>
        </div>
      </div>
    </footer>
  );
}
