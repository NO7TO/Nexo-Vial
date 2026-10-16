/** Datos públicos de un video (sin rutas de archivo ni URLs de reproducción). */
export function serializeVideo(video, { storage, baseUrl }) {
  return {
    id: String(video._id),
    slug: video.slug,
    titulo: video.titulo,
    descripcion: video.descripcion,
    modulo: video.modulo,
    orden: video.orden,
    duracion_segundos: video.duracion_segundos,
    miniatura_url: storage.thumbnailUrl({ baseUrl, video }),
    acceso: video.acceso,
  };
}

/** URL pública de esta API: PUBLIC_API_URL o, si no está, la del propio request. */
export function resolveBaseUrl(req, config) {
  return config.publicApiUrl ?? `${req.protocol}://${req.get('host')}`;
}
