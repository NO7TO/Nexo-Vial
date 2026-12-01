import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { hasSessionHint, setSessionHint } from '../lib/storage.js';
import { clearCursoCache } from '../hooks/useCurso.js';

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
    acceso: null,
    fin: null,
  }));

  const applySession = useCallback((data, fin = null) => {
    setSessionHint(Boolean(data?.user));
    setState({ status: 'ready', user: data?.user ?? null, acceso: data?.acceso ?? null, fin: data?.user ? null : fin });
  }, []);

  // Setters estables: las páginas los usan dentro de efectos sin provocar recargas en cadena.
  const setUser = useCallback((user) => setState((s) => ({ ...s, user })), []);
  const setAcceso = useCallback((acceso) => setState((s) => ({ ...s, acceso })), []);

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
      isStaff: state.user?.rol === 'instructor' || state.user?.rol === 'admin',
      isAdmin: state.user?.rol === 'admin',
      refresh,
      async login(credentials) {
        const data = await api.login(credentials);
        clearCursoCache();
        applySession(data);
        return data;
      },
      async register(data) {
        const res = await api.register(data);
        clearCursoCache();
        applySession(res);
        return res;
      },
      async logout() {
        await api.logout().catch(() => {});
        clearCursoCache();
        applySession(null, 'logout');
      },
      setUser,
      setAcceso,
      clearSession(fin = 'expirada') {
        clearCursoCache();
        applySession(null, fin);
      },
    }),
    [state, refresh, applySession, setUser, setAcceso],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
