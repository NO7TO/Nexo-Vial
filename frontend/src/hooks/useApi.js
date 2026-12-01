import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Carga datos de la API con cancelación al desmontar o al cambiar las dependencias.
 * Mientras recarga conserva los datos anteriores (status 'refreshing') para que la página no parpadee.
 */
export function useApi(loader, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    loaderRef.current(ctrl.signal).then(
      (data) => setState({ status: 'ready', data, error: null }),
      (error) => {
        if (error?.name !== 'AbortError') setState((s) => ({ status: 'error', data: s.data, error }));
      },
    );
    return () => ctrl.abort();
    // Las dependencias las define quien usa el hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback(
    (updater) => setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater })),
    [],
  );
  return { ...state, reload, setData };
}
