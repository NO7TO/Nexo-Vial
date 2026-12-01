import { NavLink, Outlet } from 'react-router';
import { Suspense } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader } from '../../components/PageLoader.jsx';
import { ROL_LABEL } from '../../lib/format.js';
import '../../styles/app.css';
import '../../styles/panel.css';

const LINKS = [
  { to: '/panel', label: 'Resumen', icon: 'chart', end: true },
  { to: '/panel/modulos', label: 'Módulos', icon: 'layers' },
  { to: '/panel/alumnos', label: 'Alumnos', icon: 'users' },
];
const ADMIN_LINKS = [
  { to: '/panel/usuarios', label: 'Usuarios', icon: 'shield' },
  { to: '/panel/pagos', label: 'Pagos', icon: 'card' },
  { to: '/panel/ajustes', label: 'Ajustes', icon: 'settings' },
];

/** Panel de instructores y administradores: navegación lateral y contenido. */
export default function PanelLayout() {
  const { user, isAdmin } = useAuth();
  const links = isAdmin ? [...LINKS, ...ADMIN_LINKS] : LINKS;
  return (
    <>
      <title>Panel · Nexo Vial</title>
      <div className="panel-shell">
        <aside className="panel-nav" aria-label="Panel">
          <p className="panel-nav__who">
            <Icon name="user" size={18} />
            <span>
              <strong>{user?.nombre}</strong>
              <small>{ROL_LABEL[user?.rol]}</small>
            </span>
          </p>
          <nav>
            <ul>
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end} className={({ isActive }) => `panel-nav__link ${isActive ? 'is-active' : ''}`}>
                    <Icon name={l.icon} size={18} /> {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <NavLink to="/app" className="panel-nav__link panel-nav__back">
            <Icon name="graduation" size={18} /> Ver el curso
          </NavLink>
        </aside>
        <div className="panel-main">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </>
  );
}
