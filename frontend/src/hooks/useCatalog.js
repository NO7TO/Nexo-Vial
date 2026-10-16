import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client.js';

const CACHE_MS = 60_000;
let cache = null; // { at, data }

export function clearCatalogCache() {
  cache = null;
}

/** Ejecuta `fn` sobre cada elemento con un máximo de `limit` pedidos simultáneos. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * 1) Pide el estado de acceso (checkAccess) y la lista de videos.
 * 2) Para cada video, consulta a la API si el usuario tiene acceso.
 * 3) Devuelve solo los disponibles; los demás quedan ocultos.
 */
export async function loadCatalog() {
  const [acceso, { videos }] = await Promise.all([api.access(), api.videos()]);
  const checks = await mapLimit(videos, 4, (v) =>
    api.videoAccess(v.id).catch(() => ({ video_id: v.id, tiene_acceso: false, motivo: 'error' })),
  );
  const accessById = Object.fromEntries(checks.map((c) => [c.video_id, c]));
  const disponibles = videos.filter((v) => accessById[v.id]?.tiene_acceso);
  return {
    acceso,
    disponibles,
    ocultos: videos.length - disponibles.length,
    requierenPermiso: checks.filter((c) => c.motivo === 'permiso_requerido' || c.motivo === 'permiso_vencido').length,
  };
}

export function useCatalog() {
  const [state, setState] = useState(() =>
    cache && Date.now() - cache.at < CACHE_MS ? { status: 'ready', ...cache.data } : { status: 'loading' },
  );

  const reload = useCallback(async () => {
    setState((s) => (s.status === 'ready' ? s : { status: 'loading' }));
    try {
      const data = await loadCatalog();
      cache = { at: Date.now(), data };
      setState({ status: 'ready', ...data });
    } catch (error) {
      setState({ status: 'error', error });
    }
  }, []);

  useEffect(() => {
    if (!cache || Date.now() - cache.at >= CACHE_MS) reload();
  }, [reload]);

  return { ...state, reload };
}
