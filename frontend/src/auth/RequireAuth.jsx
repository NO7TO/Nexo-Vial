import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';
import { PageLoader } from '../components/PageLoader.jsx';

export function RequireAuth({ children }) {
  const { status, user, fin } = useAuth();
  const location = useLocation();

  if (status !== 'ready') return <PageLoader label="Verificando tu sesión…" fullHeight />;
  if (!user) {
    if (fin === 'logout') return <Navigate to="/" replace />;
    if (fin === 'eliminada') return <Navigate to="/?cuenta=eliminada" replace />;
    return <Navigate to={`/ingresar?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return children;
}

/** Solo permite volver a rutas internas del panel (evita redirecciones abiertas). */
export function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/app') && !value.startsWith('//') ? value : '/app';
}
