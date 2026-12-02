import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { hasSessionHint, setSessionHint } from '../lib/storage.js';
import { clearCatalogoCache } from '../hooks/useCatalogo.js';

const AuthContext = createContext(null);

function shouldCheckOnLoad() {
  if (typeof window === 'undefined') return false;
  const { pathname } = window.location;
  return hasSessionHint() || pathname.startsWith('/app') || pathname.startsWith('/panel');
}

export function AuthProvider({ children }) {
  // `fin` indica por qué terminó la sesión ('logout' | 'eliminada' | 'expirada'), para que las
  // páginas privadas redirijan al lugar correcto sin carreras entre navegaciones.
  const [state, setState] = useState(() => ({
    status: shouldCheckOnLoad() ? 'loading' : 'ready',
    user: null,
    // Estado de la cuenta ({ rol, activo, staff }); el acceso es por curso y lo trae cada página.
    cuenta: null,
    fin: null,
  }));

  const applySession = useCallback((data, fin = null) => {
    setSessionHint(Boolean(data?.user));
    setState({ status: 'ready', user: data?.user ?? null, cuenta: data?.cuenta ?? null, fin: data?.user ? null : fin });
  }, []);

  // Setters estables: las páginas los usan dentro de efectos sin provocar recargas en cadena.
  const setUser = useCallback((user) => setState((s) => ({ ...s, user })), []);

  const refresh = useCallback(async () => {
    try {
      applySession(await api.me());
    } catch {
      // Sin conexión con la API: quedamos como visitantes; las páginas privadas mostrarán el login.
      setState((s) => ({ ...s, status: 'ready' }));
    }
  }, [applySession]);

  useEffect(() => {
    if (state.status === 'loading') refresh();
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      // Equipo de Nexo Vial (panel). Los instructores son escuelas que compran para sus alumnos.
      isStaff: state.user?.rol === 'editor' || state.user?.rol === 'admin',
      isInstructor: state.user?.rol === 'instructor',
      isAdmin: state.user?.rol === 'admin',
      refresh,
      async login(credentials) {
        const data = await api.login(credentials);
        clearCatalogoCache();
        applySession(data);
        return data;
      },
      async register(data) {
        const res = await api.register(data);
        clearCatalogoCache();
        applySession(res);
        return res;
      },
      async logout() {
        await api.logout().catch(() => {});
        clearCatalogoCache();
        applySession(null, 'logout');
      },
      /** Sesión que la API abrió por otro camino (al elegir una contraseña nueva con un enlace). */
      iniciarSesion(data) {
        clearCatalogoCache();
        applySession(data);
      },
      setUser,
      clearSession(fin = 'expirada') {
        clearCatalogoCache();
        applySession(null, fin);
      },
    }),
    [state, refresh, applySession, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
