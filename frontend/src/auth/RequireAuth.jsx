import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';
import { PageLoader } from '../components/PageLoader.jsx';

/** roles: si se indica, además de la sesión exige uno de esos roles (si no, va a `fallback`). */
export function RequireAuth({ children, roles, fallback = '/app' }) {
  const { status, user, fin } = useAuth();
  const location = useLocation();

  if (status !== 'ready') return <PageLoader label="Verificando tu sesión…" fullHeight />;
  if (!user) {
    if (fin === 'logout') return <Navigate to="/" replace />;
    if (fin === 'eliminada') return <Navigate to="/?cuenta=eliminada" replace />;
    // Se conserva la query (p. ej. ?pago=… al volver de Mercado Pago con la sesión vencida).
    return <Navigate to={`/ingresar?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (roles && !roles.includes(user.rol)) return <Navigate to={fallback} replace />;
  return children;
}

/** Solo permite volver a rutas internas de la plataforma (evita redirecciones abiertas). */
export function safeNext(value) {
  const interna =
    typeof value === 'string' && ['/app', '/panel', '/instructor'].some((p) => value.startsWith(p)) && !value.startsWith('//');
  return interna ? value : '/app';
}

/** Adónde va cada persona al ingresar: los instructores, a sus alumnos; el resto, a sus cursos. */
export const inicioDe = (user) => (user?.rol === 'instructor' ? '/instructor' : '/app');
