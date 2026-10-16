import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Inserta una Content-Security-Policy en el index.html del build, calculada a partir de
 * VITE_API_URL (origen de la API) y VITE_MEDIA_ORIGINS (p. ej. el bucket S3 de los videos).
 */
function contentSecurityPolicy(env) {
  return {
    name: 'sacsevi-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const api = env.VITE_API_URL || '/api';
      const apiOrigin = /^https?:\/\//.test(api) ? ` ${new URL(api).origin}` : '';
      const media = (env.VITE_MEDIA_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => ` ${new URL(s).origin}`)
        .join('');
      const policy = [
        "default-src 'self'",
        `connect-src 'self'${apiOrigin}`,
        `img-src 'self' data:${apiOrigin}${media}`,
        `media-src 'self'${apiOrigin}${media}`,
        "font-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return html.replace('<!-- CSP -->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

/**
 * Reemplaza __SITE_URL__ (URL pública del sitio, para la imagen de Open Graph) en index.html.
 * Sin VITE_SITE_URL, en Render se usa la URL del servicio (RENDER_EXTERNAL_URL, disponible al compilar).
 */
function siteUrl(env) {
  const url = env.VITE_SITE_URL || process.env.RENDER_EXTERNAL_URL || '';
  return {
    name: 'sacsevi-site-url',
    transformIndexHtml(html) {
      return html.replaceAll('__SITE_URL__', url.replace(/\/+$/, ''));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // En desarrollo, /api se reenvía a la API local: el navegador ve un único origen
  // (cookies de primera parte, sin CORS) y el callback de Google pasa por el mismo proxy.
  const proxy = {
    '/api': { target: env.VITE_DEV_API_TARGET || 'http://localhost:4000', changeOrigin: false },
  };

  return {
    plugins: [react(), siteUrl(env), contentSecurityPolicy(env)],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    build: { target: 'es2022', sourcemap: false },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      css: false,
    },
  };
});
