// Bunny Stream: subida de videos desde el panel, reproducción protegida y estado de codificación.
// Documentación: https://docs.bunny.net/stream
import crypto from 'node:crypto';
import { HttpError } from '../utils/httpError.js';

const API = 'https://video.bunnycdn.com';
const EMBED = 'https://player.mediadelivery.net/embed';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/**
 * Estado del video en la API de Bunny (campo `status`):
 * 0 creado · 1 subido · 2 procesando · 3 transcodificando · 4 terminado · 5 error · 6 falló la subida.
 * Con status 3 ya puede reproducirse si hay alguna resolución disponible.
 */
export function bunnyStatusToEstado(video) {
  const status = Number(video?.status);
  if (status === 4) return 'listo';
  if (status === 5 || status === 6) return 'error';
  if (status === 0) return 'subiendo';
  if (status === 3 && String(video?.availableResolutions ?? '').trim()) return 'listo';
  return 'procesando';
}

export function createBunnyService(config, { fetchImpl = globalThis.fetch } = {}) {
  const b = config.bunny;

  const notConfigured = () =>
    new HttpError(503, 'La subida de videos todavía no está configurada (faltan las claves de Bunny Stream).', {
      code: 'bunny_no_configurado',
    });

  async function api(path, { method = 'GET', body } = {}) {
    if (!b.enabled) throw notConfigured();
    let res;
    try {
      res = await fetchImpl(`${API}${path}`, {
        method,
        headers: { AccessKey: b.apiKey, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new HttpError(502, 'No pudimos comunicarnos con Bunny Stream. Probá de nuevo en un rato.', {
        code: 'bunny_sin_conexion',
      });
    }
    if (!res.ok) {
      const detalle = (await res.text().catch(() => '')).slice(0, 300);
      throw new HttpError(
        res.status === 404 ? 404 : 502,
        res.status === 404 ? 'Ese video no existe en Bunny Stream.' : 'Bunny Stream respondió con un error.',
        {
          code: res.status === 404 ? 'bunny_video_no_encontrado' : 'bunny_error',
          details: { status: res.status, detalle },
        },
      );
    }
    return res.status === 204 ? null : res.json();
  }

  function listVideos({ page = 1, search = '' } = {}) {
    const params = new URLSearchParams({ page: String(page), itemsPerPage: '100', orderBy: 'date' });
    if (search) params.set('search', search);
    return api(`/library/${encodeURIComponent(b.libraryId)}/videos?${params}`);
  }

  return {
    get enabled() {
      return b.enabled;
    },

    /** URL del reproductor (iframe). Con BUNNY_TOKEN_KEY la URL vence en `expiresAt`. */
    embedUrl(videoId, expiresAt) {
      const url = new URL(`${EMBED}/${encodeURIComponent(b.libraryId)}/${encodeURIComponent(videoId)}`);
      if (b.tokenKey) {
        const expires = Math.floor(expiresAt.getTime() / 1000);
        url.searchParams.set('token', sha256(`${b.tokenKey}${videoId}${expires}`));
        url.searchParams.set('expires', String(expires));
      }
      url.searchParams.set('autoplay', 'false');
      url.searchParams.set('preload', 'true');
      url.searchParams.set('responsive', 'true');
      return url.toString();
    },

    thumbnailUrl(video) {
      if (!b.cdnHostname || !video?.guid) return '';
      return `https://${b.cdnHostname}/${video.guid}/${video.thumbnailFileName || 'thumbnail.jpg'}`;
    },

    createVideo(title) {
      return api(`/library/${encodeURIComponent(b.libraryId)}/videos`, { method: 'POST', body: { title: String(title).slice(0, 200) } });
    },

    getVideo(videoId) {
      return api(`/library/${encodeURIComponent(b.libraryId)}/videos/${encodeURIComponent(videoId)}`);
    },

    listVideos({ page = 1, search = '' } = {}) {
      return listVideos({ page, search });
    },

    /** Todos los videos de la biblioteca (recorre las páginas de a 100, hasta 2000 videos). */
    async listAllVideos() {
      const items = [];
      for (let page = 1; page <= 20; page += 1) {
        const data = await listVideos({ page });
        const lote = data?.items ?? [];
        items.push(...lote);
        if (lote.length < 100 || items.length >= Number(data?.totalItems ?? 0)) break;
      }
      return items;
    },

    /**
     * Credenciales para que el navegador suba el archivo directo a Bunny por TUS
     * (la clave de la API nunca sale del servidor): firma = SHA256(library + apiKey + vencimiento + video).
     */
    uploadCredentials(videoId, { expiresInSeconds = 24 * 3600, now = Date.now() } = {}) {
      if (!b.enabled) throw notConfigured();
      const expire = Math.floor(now / 1000) + expiresInSeconds;
      return {
        endpoint: `${API}/tusupload`,
        headers: {
          AuthorizationSignature: sha256(`${b.libraryId}${b.apiKey}${expire}${videoId}`),
          AuthorizationExpire: String(expire),
          VideoId: videoId,
          LibraryId: String(b.libraryId),
        },
      };
    },

    /**
     * Firma del webhook: hex(HMAC-SHA256(cuerpo crudo, Read-only API key)).
     * Devuelve null si no hay secreto configurado (igual se vuelve a consultar el video a la API).
     */
    verifyWebhook(rawBody, signature) {
      if (!b.webhookSecret) return null;
      if (typeof signature !== 'string' || !signature) return false;
      const expected = crypto.createHmac('sha256', b.webhookSecret).update(rawBody).digest('hex');
      const a = Buffer.from(expected, 'utf8');
      const c = Buffer.from(signature.trim().toLowerCase(), 'utf8');
      return a.length === c.length && crypto.timingSafeEqual(a, c);
    },
  };
}
