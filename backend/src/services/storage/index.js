import path from 'node:path';
import { HttpError } from '../../utils/httpError.js';

const isAbsoluteUrl = (s) => /^https?:\/\//i.test(s ?? '');

/** Miniaturas: URL absoluta guardada en el video o archivo servido por la API desde media/thumbs. */
function thumbnailUrl({ baseUrl, video }) {
  if (!video.miniatura) return null;
  if (isAbsoluteUrl(video.miniatura)) return video.miniatura;
  return `${baseUrl}/api/media/thumbs/${encodeURIComponent(video.miniatura)}`;
}

/**
 * Driver local: los videos están en MEDIA_DIR/videos y la API los sirve con soporte de Range,
 * protegidos por un token de streaming de corta duración.
 */
export function createLocalStorage({ mediaDir }) {
  const videosDir = path.join(mediaDir, 'videos');
  const thumbsDir = path.join(mediaDir, 'thumbs');
  return {
    driver: 'local',
    needsStreamToken: true,
    videosDir,
    thumbsDir,
    thumbnailUrl,
    resolveVideoFile(archivo) {
      const full = path.resolve(videosDir, archivo);
      if (!full.startsWith(videosDir + path.sep)) {
        throw new HttpError(400, 'Ruta de archivo inválida.', { code: 'ruta_invalida' });
      }
      return full;
    },
    async sourceUrl({ baseUrl, video, index, token }) {
      return `${baseUrl}/api/modulos/${String(video._id)}/stream?f=${index}&token=${encodeURIComponent(token)}`;
    },
  };
}

/**
 * Driver S3 (AWS S3, Cloudflare R2, DigitalOcean Spaces, etc.): la API entrega URLs prefirmadas
 * y el navegador descarga el video directo del bucket, sin pasar por el backend.
 */
export async function createS3Storage({ mediaDir, s3 }) {
  const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const client = new S3Client({ region: s3.region, endpoint: s3.endpoint, forcePathStyle: s3.forcePathStyle });
  return {
    driver: 's3',
    needsStreamToken: false,
    thumbsDir: path.join(mediaDir, 'thumbs'),
    thumbnailUrl,
    async sourceUrl({ video, index, expiresInSeconds }) {
      const fuente = video.fuentes[index];
      const command = new GetObjectCommand({
        Bucket: s3.bucket,
        Key: `${s3.prefix}videos/${fuente.archivo}`,
        ResponseContentType: fuente.tipo,
      });
      // S3 admite como máximo 7 días de validez para una URL prefirmada.
      return getSignedUrl(client, command, { expiresIn: Math.max(60, Math.min(expiresInSeconds, 604_800)) });
    },
  };
}

export async function createStorage(config) {
  return config.storage.driver === 's3'
    ? createS3Storage({ mediaDir: config.storage.mediaDir, s3: config.storage.s3 })
    : createLocalStorage({ mediaDir: config.storage.mediaDir });
}
