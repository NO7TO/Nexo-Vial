import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { Logo } from './Logo.jsx';
import { Icon } from './Icon.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const LANDING_LINKS = [
  { href: '/#servicios', label: 'Servicios' },
  { href: '/#metodo', label: 'Método' },
  { href: '/#plataforma', label: 'Capacitación online' },
  { href: '/#contacto', label: 'Contacto' },
];

export function SiteHeader() {
  const { user, status, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const inApp = location.pathname.startsWith('/app');

  // Cierra el menú móvil al navegar.
  useEffect(() => setOpen(false), [location.pathname, location.hash]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="site-header">
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <div className="container site-header__inner">
        <Link to={user ? '/app' : '/'} className="site-header__brand" aria-label="SACSEVI, ir al inicio">
          <Logo />
        </Link>

        <button
          type="button"
          className="site-header__toggle"
          aria-expanded={open}
          aria-controls="menu-principal"
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name={open ? 'close' : 'menu'} size={24} />
          <span className="sr-only">{open ? 'Cerrar menú' : 'Abrir menú'}</span>
        </button>

        <nav id="menu-principal" className={`site-nav ${open ? 'is-open' : ''}`} aria-label="Principal">
          {inApp && user ? (
            <ul className="site-nav__links">
              <li>
                <NavLink to="/app" end>
                  Mis videos
                </NavLink>
              </li>
              <li>
                <NavLink to="/app/cuenta">Mi cuenta</NavLink>
              </li>
            </ul>
          ) : (
            <ul className="site-nav__links">
              {LANDING_LINKS.map((l) => (
                <li key={l.href}>
                  <Link to={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          )}

          <div className="site-nav__actions">
            {status === 'loading' ? (
              // Verificando una sesión recordada: mostramos el acceso al panel sin parpadeos.
              <Link className="btn btn--primary btn--sm" to="/app">
                Mis videos
              </Link>
            ) : user ? (
              <>
                {!inApp ? (
                  <Link className="btn btn--primary btn--sm" to="/app">
                    Mis videos
                  </Link>
                ) : null}
                <button type="button" className="btn btn--ghost btn--sm" onClick={handleLogout}>
                  Salir
                </button>
              </>
            ) : (
              <>
                <Link className="btn btn--ghost btn--sm" to="/ingresar">
                  Ingresar
                </Link>
                <Link className="btn btn--primary btn--sm" to="/registro">
                  Crear cuenta
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
