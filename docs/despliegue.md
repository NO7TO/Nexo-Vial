# Despliegue

## Opción rápida: un solo servicio en Render (plan gratuito)

Es la forma más simple de tener el sitio publicado. Un único *Web Service* de Render compila el frontend, y la API lo sirve junto con los videos de ejemplo. Todo queda en el mismo origen, así que las cookies de sesión funcionan en todos los navegadores sin configurar dominios.

| Campo | Valor |
| --- | --- |
| Runtime | Node |
| Build Command | `npm run render:build` |
| Start Command | `npm run render:start` |
| Health Check Path | `/api/health` |
| Región | Virginia (la misma que el cluster de Atlas, AWS us-east-1) |

| Variable | Valor |
| --- | --- |
| `NODE_VERSION` | `24` |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | la cadena de Atlas: `mongodb+srv://usuario:clave@…mongodb.net/sacsevi?retryWrites=true&w=majority` |
| `JWT_SECRET` | botón **Generate** del panel de Render (valor aleatorio) |
| `STATIC_DIR` | `../frontend/dist` |
| `SEED_ON_START` | `true` (si la base no tiene videos, carga `media/catalog.json` al iniciar) |
| `TRUST_PROXY` | `1` |
| `ENABLE_CRON` | `true` |
| `BCRYPT_ROUNDS` | `10` (la instancia gratuita tiene poca CPU) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | cuando tengas las credenciales ([guía](google-oauth.md)) |

`FRONTEND_URL`, el callback de Google y la URL para compartir en redes se deducen de la URL del servicio (`RENDER_EXTERNAL_URL`, por ejemplo `https://sacsevi.onrender.com`). Definilos a mano solo cuando conectes un dominio propio. En Google Auth Platform registrá `https://<tu-servicio>.onrender.com/api/auth/google/callback`.

El build también descarga el logo oficial de Google para el botón (`npm run brand:google`). Si la descarga falla, el build sigue y el botón se muestra sin logo.

Limitaciones del plan gratuito:

- El servicio se duerme después de 15 minutos sin visitas y la primera visita tarda alrededor de un minuto en despertarlo. Por eso la tarea de expiración corre también cada vez que el servicio arranca, además de la programada a las 03:00.
- El disco no es persistente: se sirven los videos incluidos en el repositorio. Para los videos reales, usá un bucket R2/S3 (paso 3 de la guía completa).
- Para tráfico real conviene el plan Starter (siempre encendido) o el Blueprint completo que se describe a continuación.

## Arquitectura recomendada

```mermaid
flowchart LR
  U((Usuarios)) -->|https://sacsevi.com| FE[Frontend estático<br/>Netlify · Vercel · Render]
  U -->|https://api.sacsevi.com| API[API Express<br/>Render Web Service<br/>1..N instancias]
  U -->|URL prefirmada temporal| R2[(Videos<br/>Cloudflare R2 / S3)]
  API --> DB[(MongoDB Atlas)]
  API -.->|rate limit compartido| KV[(Redis / Key Value<br/>opcional)]
  CRON[Cron Job nocturno<br/>npm run job:expire] --> DB
```

- **Frontend y API en el mismo dominio** (`sacsevi.com` y `api.sacsevi.com`): las cookies de sesión son de primera parte y funcionan en todos los navegadores (incluido Safari).
- **Videos en un bucket privado** (R2 no cobra la transferencia de salida, ideal para video): el navegador los descarga directo del bucket con URLs firmadas que vencen; la API no consume ancho de banda.
- **API sin estado**: sesión en JWT (cookie), `state` de OAuth en cookie cifrada, nada en memoria → se pueden sumar instancias.
- **Misma región** para la API y la base (por ejemplo Render *Virginia* + Atlas *AWS us-east-1*).

## Paso a paso (Render + Atlas + R2 + Netlify)

### 1. Repositorio
Subí la carpeta del proyecto a un repositorio de GitHub/GitLab. Si el frontend se compila fuera de Render con `npm run render:build`, incluí `frontend/public/brand/google-g.png` después de ejecutar `npm run brand:google --prefix frontend`.

### 2. MongoDB Atlas
1. Creá un cluster (el gratuito M0 alcanza para empezar) en **AWS us-east-1** o la región que elijas para la API.
2. **Database Access** → usuario con permiso *readWrite* sobre la base `sacsevi`.
3. **Network Access** → permití las IPs de salida de tu servicio (Render las muestra en *Outbound IPs*) o `0.0.0.0/0` si tu plan no tiene IPs fijas.
4. Copiá la cadena `mongodb+srv://usuario:clave@cluster.xxxxx.mongodb.net/sacsevi`.

### 3. Videos en Cloudflare R2 (o AWS S3)
1. Creá un bucket **privado** (`sacsevi-videos`).
2. Creá un token/API key con permiso de **lectura** sobre ese bucket.
3. Subí los videos con el prefijo `videos/` (con [rclone](https://rclone.org/) o la AWS CLI):
   ```bash
   aws s3 sync backend/media/videos s3://sacsevi-videos/videos --endpoint-url https://<account-id>.r2.cloudflarestorage.com
   ```
4. Las miniaturas se siguen sirviendo desde la API (`backend/media/thumbs`, incluidas en el repo).
5. Variables: `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION=auto` (R2) o la región de AWS, `S3_ENDPOINT` (solo R2/Spaces), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.

> ¿Pocos videos y poco tráfico? Podés dejar `STORAGE_DRIVER=local` y servirlos desde la API, pero en Render necesitás un *Persistent Disk* (el disco del servicio se borra en cada deploy) o incluir los videos en el repositorio.

### 4. API y tarea nocturna en Render
1. En Render: **New → Blueprint** y elegí el repositorio. `render.yaml` crea `sacsevi-api`, `sacsevi-expirar-usuarios` (cron 06:00 UTC = 03:00 en Montevideo) y `sacsevi-web`.
2. Completá las variables marcadas como `sync: false` (`MONGODB_URI`, `FRONTEND_URL`, `PUBLIC_API_URL`, Google, S3). `JWT_SECRET` se genera solo y el cron lo copia de la API.
3. Verificá `https://sacsevi-api.onrender.com/api/health` → `{"status":"ok","db":"conectada"}`.
4. Cargá el catálogo en la base de producción una vez (desde tu PC, con `MONGODB_URI` de Atlas en `backend/.env`):
   ```bash
   npm run seed --prefix backend          # sin --demo en producción
   ```

### 5. Frontend
- **Netlify** (o el sitio estático `sacsevi-web` del Blueprint): *Base directory* `frontend`, build `npm run build`, publish `dist` (ya está en `frontend/netlify.toml`).
- **Vercel**: *Root Directory* `frontend` (usa `frontend/vercel.json`).
- Variables de build:
  - `VITE_API_URL=https://api.sacsevi.com/api`
  - `VITE_SITE_URL=https://sacsevi.com` (para la imagen al compartir el enlace en redes y WhatsApp)
  - `VITE_MEDIA_ORIGINS=https://<account-id>.r2.cloudflarestorage.com` (o `https://sacsevi-videos.s3.amazonaws.com`), para que la Content-Security-Policy permita cargar los videos.

Las variables `VITE_*` se leen **al compilar**: si las cambiás, volvé a desplegar el frontend.

### 6. Dominio, DNS y SSL

| Registro | Nombre | Valor | Para |
| --- | --- | --- | --- |
| `A` (o `ALIAS`/`ANAME` → `apex-loadbalancer.netlify.com` si tu DNS lo permite) | `sacsevi.com` | `75.2.60.5` | Frontend en Netlify |
| `CNAME` | `www` | `<tu-sitio>.netlify.app` | Frontend en Netlify |
| `CNAME` | `api` | `sacsevi-api.onrender.com` | API en Render |

(Si el frontend está en Render o Vercel, usá los valores que muestra cada panel al agregar el dominio.)

1. Agregá `sacsevi.com`/`www.sacsevi.com` en Netlify y `api.sacsevi.com` en Render (*Settings → Custom Domains*).
2. **SSL/TLS**: Netlify y Render emiten y renuevan automáticamente certificados de Let's Encrypt cuando el DNS apunta bien (puede demorar hasta que propague, a veces 24-48 h). La API y el frontend envían `Strict-Transport-Security`, así que todo queda forzado a HTTPS.
3. Actualizá las variables:
   - API: `FRONTEND_URL=https://sacsevi.com`, `PUBLIC_API_URL=https://api.sacsevi.com`, `GOOGLE_CALLBACK_URL=https://api.sacsevi.com/api/auth/google/callback`
   - Frontend: `VITE_API_URL=https://api.sacsevi.com/api` y `VITE_SITE_URL=https://sacsevi.com` → redeploy
   - Google Auth Platform: agregá el URI de redirección de producción y `sacsevi.com` en dominios autorizados.

### 7. Verificación final
- [ ] `/api/health` responde `ok`.
- [ ] Registro con email → panel con 90 días de acceso.
- [ ] "Continuar con Google" → vuelve a `/app` con sesión.
- [ ] Un video se reproduce en Chrome, Safari (iPhone) y Firefox.
- [ ] `npx lighthouse https://sacsevi.com --view` ≥ 90 en las cuatro categorías.

## Sin dominio propio todavía

`*.onrender.com`, `*.netlify.app` y `*.vercel.app` son dominios distintos para el navegador: Safari y Firefox bloquean las cookies entre ellos. Para probar antes de tener dominio, hacé que el frontend reenvíe `/api` a la API (así todo queda en el mismo origen):

1. Descomentá el bloque `[[redirects]]` de `/api/*` en `frontend/netlify.toml` (o agregá un *rewrite* equivalente en Vercel/Render) apuntando a tu API.
2. Frontend: `VITE_API_URL=/api` y `VITE_MEDIA_ORIGINS=https://sacsevi-api.onrender.com` (y el bucket, si usás S3).
3. API: `FRONTEND_URL=https://<tu-sitio>.netlify.app`, `PUBLIC_API_URL=https://sacsevi-api.onrender.com`, `GOOGLE_CALLBACK_URL=https://<tu-sitio>.netlify.app/api/auth/google/callback` y `TRUST_PROXY=2` (hay dos proxies delante: Netlify y Render).
4. Registrá ese mismo callback en Google.

## Escalado horizontal

La API está preparada para correr en varias instancias detrás del balanceador:

| Qué | Cómo |
| --- | --- |
| Sesiones | JWT firmado en cookie: cualquier instancia valida cualquier request. |
| Login con Google | `state` + PKCE en cookie cifrada, sin sesión en memoria. |
| Rate limit compartido | Definí `REDIS_URL` (Render Key Value, Upstash, Redis Cloud): todas las instancias comparten los contadores. |
| Tarea nocturna | `ENABLE_CRON=false` en las instancias web y un único Cron Job (`npm run job:expire`). Es idempotente. |
| Videos | Servidos desde R2/S3 (o un CDN delante), no desde las instancias. |
| Base de datos | Pool de 20 conexiones por instancia; Atlas escala verticalmente o con réplicas. |
| IP real del cliente | `TRUST_PROXY=1` en Render/Heroku (2 si además hay un proxy como Netlify). |

En Render: descomentá `scaling` (autoescalado por CPU/memoria, requiere workspace Pro) o fijá `numInstances`. En Heroku: `heroku ps:scale web=3`.

## Alternativas

**Heroku**
```bash
heroku create sacsevi-api
heroku config:set NODE_ENV=production MONGODB_URI=... JWT_SECRET=... FRONTEND_URL=... PUBLIC_API_URL=... TRUST_PROXY=1 ENABLE_CRON=false
git subtree push --prefix backend heroku main
heroku addons:create scheduler:standard   # tarea diaria: npm run job:expire a las 06:00 UTC
```

**DigitalOcean / VPS con Docker** — `backend/Dockerfile` + [Caddy](https://caddyserver.com/) como proxy con HTTPS automático:
```caddyfile
api.sacsevi.com {
  reverse_proxy api:4000
}
sacsevi.com, www.sacsevi.com {
  root * /srv/www
  try_files {path} /index.html
  file_server
  encode zstd gzip
}
```
También podés servir el frontend desde la propia API con `STATIC_DIR=../frontend/dist` (un solo servicio, mismo origen).

**AWS** — frontend en S3 + CloudFront (error 403/404 → `/index.html` con 200), API en App Runner/ECS con el Dockerfile, videos en S3 (opcionalmente detrás de CloudFront con URLs firmadas) y DocumentDB o Atlas.

## Variables de entorno de producción (API)

| Variable | Ejemplo | Obligatoria |
| --- | --- | --- |
| `NODE_ENV` | `production` | Sí |
| `MONGODB_URI` | `mongodb+srv://…/sacsevi` | Sí |
| `JWT_SECRET` | 48+ caracteres aleatorios | Sí |
| `FRONTEND_URL` | `https://sacsevi.com` | Sí |
| `PUBLIC_API_URL` | `https://api.sacsevi.com` | Sí |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | ver docs/google-oauth.md | Para Google |
| `TRUST_PROXY` | `1` | Sí, detrás de un proxy |
| `STORAGE_DRIVER` + `S3_*` + `AWS_*` | `s3` | Si usás bucket |
| `ENABLE_CRON` | `false` (si hay Cron Job aparte) | — |
| `REDIS_URL` | `redis://…` | Con varias instancias |
| `ACCESS_DAYS` | `90` | — |
| `PURGE_AFTER_DAYS` | `365` | Recomendado (RGPD) |

La lista completa con descripciones está en `backend/.env.example`.
