import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

// Datos públicos del curso (precio, días de acceso, temario). Se piden una sola vez por visita.
let cache = null;

export function clearCursoCache() {
  cache = null;
}

function loadCurso() {
  cache ??= api.curso().catch((err) => {
    cache = null;
    throw err;
  });
  return cache;
}

export function useCurso() {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let vivo = true;
    loadCurso()
      .then((data) => vivo && setState({ data, error: null, loading: false }))
      .catch((error) => vivo && setState({ data: null, error, loading: false }));
    return () => {
      vivo = false;
    };
  }, []);
  return state;
}
