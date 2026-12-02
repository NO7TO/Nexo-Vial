import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

// Catálogo público: los cursos publicados con su precio, días de acceso y temario.
// Se pide una sola vez por visita; el panel lo invalida al cambiar cursos o módulos.
let cache = null;

export function clearCatalogoCache() {
  cache = null;
}

function loadCatalogo() {
  cache ??= api.cursos().catch((err) => {
    cache = null;
    throw err;
  });
  return cache;
}

export function useCatalogo() {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let vivo = true;
    loadCatalogo()
      .then((data) => vivo && setState({ data, error: null, loading: false }))
      .catch((error) => vivo && setState({ data: null, error, loading: false }));
    return () => {
      vivo = false;
    };
  }, []);
  return state;
}
