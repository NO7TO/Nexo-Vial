import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { Logo } from './Logo.jsx';
import { Icon } from './Icon.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const LANDING_LINKS = [
  { href: '/#nosotros', label: 'Nosotros' },
  { href: '/#cursos', label: 'Cursos' },
  { href: '/#preguntas', label: 'Preguntas' },
  { href: '/#contacto', label: 'Contacto' },
];

export function SiteHeader() {
  const { user, status, logout, isStaff, isInstructor } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const inApp = ['/app', '/panel', '/instructor'].some((p) => location.pathname.startsWith(p));
  const inicio = isInstructor ? '/instructor' : '/app';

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
        <Link to={user ? inicio : '/'} className="site-header__brand" aria-label="Nexo Vial, ir al inicio">
          <Logo variant="auto" />
        </Link>

        {/* Arriba a la derecha: el modo oscuro y, en el celular, el botón del menú. */}
        <div className="site-header__end">
          <ThemeToggle />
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
        </div>

        <nav id="menu-principal" className={`site-nav ${open ? 'is-open' : ''}`} aria-label="Principal">
          {inApp && user ? (
            <ul className="site-nav__links">
              {isInstructor ? (
                <li>
                  <NavLink to="/instructor">Mis alumnos</NavLink>
                </li>
              ) : null}
              <li>
                <NavLink to="/app" end>
                  Mis cursos
                </NavLink>
              </li>
              {isStaff ? (
                <li>
                  <NavLink to="/panel">Panel</NavLink>
                </li>
              ) : null}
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
              // Verificando una sesión recordada: mostramos el acceso a los cursos sin parpadeos.
              <Link className="btn btn--primary btn--sm" to="/app">
                Mis cursos
              </Link>
            ) : user ? (
              <>
                {!inApp ? (
                  <Link className="btn btn--primary btn--sm" to={inicio}>
                    {isInstructor ? 'Mis alumnos' : 'Mis cursos'}
                  </Link>
                ) : null}
                <button type="button" className="btn btn--outline btn--sm" onClick={handleLogout}>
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
