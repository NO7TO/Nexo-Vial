# SACSEVI · Plataforma de videos con acceso temporal

Landing page de **S.A.C.SE.VI.** (Servicio de Asesoramiento y Capacitación en Seguridad Vial) + plataforma donde cada persona que se registra —con email y contraseña o con Google— accede a la serie de videos de capacitación durante **90 días**.

![Landing](docs/img/landing.webp)

| Panel de videos | Reproductor |
| --- | --- |
| ![Panel](docs/img/panel-videos.webp) | ![Reproductor](docs/img/reproductor.webp) |

## Qué incluye

| Requisito | Implementación |
| --- | --- |
| Landing atractiva y responsive con CTA de registro | `frontend/src/pages/Landing.jsx` · contenido tomado de los documentos de SACSEVI · Lighthouse móvil 97/100/100/100 ([detalle](docs/rendimiento.md)) |
| React + HTML/CSS/JS | React 19 + Vite 8 + React Router 8, CSS propio con tokens de diseño ([docs/diseno.md](docs/diseno.md)) |
| Node.js + Express | Express 5 (`backend/src/app.js`) |
| Modelos de usuarios, videos y permisos (Mongoose) | `backend/src/models/` → `User`, `Video`, `Permission` |
| Registro y login con email/contraseña | `POST /api/auth/register`, `POST /api/auth/login` (bcrypt + sesión JWT en cookie httpOnly) |
| Listado de videos solo para autenticados | `GET /api/videos` |
| Endpoint para comprobar el acceso activo | `GET /api/access` (checkAccess) y `GET /api/access/videos/:id` (por video) |
| Google OAuth con Passport.js + callback | `passport-google-oauth20` con `state` y PKCE · `GET /api/auth/google` y `GET /api/auth/google/callback` ([guía](docs/google-oauth.md)) |
| Botón "Iniciar sesión con Google" según las guías de marca | `frontend/src/components/GoogleButton.jsx` (tema claro, Google Sans, logo oficial) |
| Campo `fecha_expiracion` = alta + 90 días | `User.fecha_expiracion`, configurable con `ACCESS_DAYS` |
| checkAccess: fecha actual < `fecha_expiracion` | `backend/src/services/access.service.js` |
| Tarea nocturna que desactiva usuarios expirados | `node-cron` a las 03:00 (Montevideo) o `npm run job:expire` como cron externo |
| Frontend: lista de videos + chequeo de acceso por video, ocultar los no disponibles, aviso de vencimiento | `frontend/src/hooks/useCatalog.js`, `Dashboard.jsx`, `AccessBanner.jsx` |
| Videos compatibles con todos los navegadores modernos | MP4 H.264/AAC con *faststart* + alternativa WebM VP9/Opus · `npm run media:check` ([docs/videos.md](docs/videos.md)) |
| Rate limit por IP | `express-rate-limit` (general, login, registro y streaming) con Redis opcional para varias instancias |
| RGPD y política de privacidad | `/privacidad`, exportar/corregir/eliminar datos desde "Mi cuenta", solo cookies técnicas ([docs/rgpd.md](docs/rgpd.md)) |
| Despliegue, DNS/SSL y escalado horizontal | Un solo servicio Render (plan gratuito) con `npm run render:build` / `render:start`, o el Blueprint completo `render.yaml`, `frontend/netlify.toml`, `frontend/vercel.json`, `backend/Dockerfile` ([docs/despliegue.md](docs/despliegue.md)) |
| Tests | 83 tests de backend + 12 de frontend · CI en `.github/workflows/ci.yml` |

## Cómo funciona el acceso

```mermaid
sequenceDiagram
  actor U as Usuario
  participant W as Frontend (React)
  participant A as API (Express)
  participant G as Google
  participant DB as MongoDB
  U->>W: Crea su cuenta (email o Google)
  W->>A: POST /api/auth/register  ·  o GET /api/auth/google → G → /api/auth/google/callback
  A->>DB: Usuario con fecha_expiracion = hoy + 90 días
  A-->>W: Cookie de sesión httpOnly
  W->>A: GET /api/access y GET /api/videos
  loop por cada video
    W->>A: GET /api/access/videos/:id
    A-->>W: tiene_acceso + URL de reproducción temporal (2 h)
  end
  W-->>U: Muestra solo los videos disponibles y cuándo vence el acceso
  Note over A,DB: Todas las noches: activo = false si fecha_expiracion ya pasó
```

Los videos nunca tienen una URL pública: el reproductor recibe un enlace firmado que vence a las 2 horas (o antes, si vence el acceso del usuario). Con almacenamiento en S3/R2 la API entrega URLs prefirmadas del bucket.

## Puesta en marcha local

Requisitos: **Node.js 24 LTS** (mínimo 22.22), **MongoDB** (con Docker o un cluster gratuito de Atlas) y, opcionalmente, **ffmpeg** para agregar videos.

```bash
# 1. Dependencias (instala también backend/ y frontend/)
npm install

# 2. Configuración de la API
cp backend/.env.example backend/.env
#    Completá JWT_SECRET (generalo con el comando del archivo) y MONGODB_URI

# 3. Base de datos local (o usá la URI de Atlas en el .env)
npm run db:up

# 4. Catálogo de videos de ejemplo + usuarios de prueba
npm run seed

# 5. Logo oficial de Google para el botón (una sola vez)
npm run brand:google --prefix frontend

# 6. Levantar API (puerto 4000) y frontend (puerto 5173)
npm run dev
```

Abrí <http://localhost:5173>. En Windows, usá `copy` en lugar de `cp`.

Usuarios de prueba (contraseña `Demo12345!`):

| Email | Situación |
| --- | --- |
| `demo@sacsevi.local` | Acceso vigente por 90 días + permiso para el módulo para organizaciones |
| `vence@sacsevi.local` | Acceso que vence en 5 días (aviso de vencimiento) |
| `expirado@sacsevi.local` | Acceso vencido (sin videos, opción de renovar) |

Para habilitar "Continuar con Google" en local, seguí [docs/google-oauth.md](docs/google-oauth.md) y completá `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + frontend con recarga automática |
| `npm test` | Tests de backend y frontend |
| `npm run build` | Build de producción del frontend (`frontend/dist`) |
| `npm run seed` | Carga `backend/media/catalog.json` y los usuarios de prueba |
| `npm run media:add --prefix backend -- video.mov --titulo "..."` | Convierte un video real a MP4 compatible, genera la miniatura y lo agrega al catálogo |
| `npm run media:check --prefix backend` | Verifica códecs, *faststart* y archivos de todo el catálogo |
| `npm run access:extend --prefix backend -- persona@empresa.com 90` | Renueva/extiende el acceso de un usuario |
| `npm run access:grant --prefix backend -- persona@empresa.com gestion-de-riesgos-viales` | Habilita un video restringido a un usuario |
| `npm run job:expire --prefix backend` | Ejecuta una vez la tarea de expiración |

## Estructura

```
sacsevi-videos/
├── backend/                 API Node.js + Express + Mongoose
│   ├── src/
│   │   ├── app.js           Middlewares, rutas y seguridad
│   │   ├── server.js        Arranque, conexión a MongoDB, cron y apagado ordenado
│   │   ├── config/          Variables de entorno validadas (zod) y conexión a la base
│   │   ├── models/          User, Video, Permission
│   │   ├── auth/            Passport (Google), cookie de sesión y state/PKCE
│   │   ├── routes/          auth, videos (+ streaming), access, account, health
│   │   ├── services/        Reglas de acceso, tokens, usuarios, almacenamiento local/S3
│   │   ├── middleware/      Sesión, validación, rate limit, CSRF, errores
│   │   ├── jobs/            Tarea nocturna de expiración
│   │   └── scripts/         Seed, alta de videos, renovaciones, permisos
│   ├── media/               Videos de ejemplo, miniaturas y catalog.json
│   └── tests/               Vitest + Supertest + MongoDB en memoria
├── frontend/                React + Vite
│   ├── src/pages/           Landing, Ingresar, Registro, Mis videos, Video, Mi cuenta, Privacidad
│   ├── src/components/      Header, Footer, GoogleButton, AccessBanner, VideoCard...
│   ├── src/config/site.js   Datos de contacto y legales (completar)
│   └── netlify.toml / vercel.json
├── docs/                    Guías de Google OAuth, despliegue, videos, RGPD, rendimiento y diseño
├── render.yaml              Blueprint de Render (API + cron + sitio estático)
└── docker-compose.yml       MongoDB local
```

## API

| Método y ruta | Descripción |
| --- | --- |
| `POST /api/auth/register` | Alta con nombre, email, contraseña y aceptación de la política de privacidad |
| `POST /api/auth/login` · `POST /api/auth/logout` | Ingreso y cierre de sesión |
| `GET /api/auth/me` | Usuario actual y estado de su acceso (o `null`) |
| `GET /api/auth/google` · `GET /api/auth/google/callback` | Flujo OAuth con Google |
| `GET /api/access` | **checkAccess**: `tiene_acceso`, `motivo`, `fecha_expiracion`, `dias_restantes` |
| `GET /api/access/videos/:id` | Acceso a un video y sus fuentes reproducibles temporales |
| `GET /api/videos` · `GET /api/videos/:id` | Catálogo (solo metadatos) |
| `GET /api/videos/:id/stream?token=…` | Streaming con soporte de Range (driver local) |
| `GET /api/account/export` · `PATCH /api/account` · `DELETE /api/account` | Derechos RGPD |
| `GET /api/health` | Estado de la API y de la base |

Detalle con ejemplos en [docs/api.md](docs/api.md).

## Antes de publicar

- [ ] Completar los datos de contacto, redes y datos legales en `frontend/src/config/site.js` (hoy tienen valores de ejemplo).
- [ ] Revisar la política de privacidad con un profesional ([docs/rgpd.md](docs/rgpd.md)).
- [ ] Crear las credenciales de Google y publicar la app en Google Auth Platform ([docs/google-oauth.md](docs/google-oauth.md)).
- [ ] Descargar el logo oficial de Google (`npm run brand:google --prefix frontend`).
- [ ] Cargar los videos reales (`npm run media:add`) y subirlos al bucket ([docs/videos.md](docs/videos.md)).
- [ ] Desplegar, configurar el dominio y volver a medir con Lighthouse ([docs/despliegue.md](docs/despliegue.md)).

## Próximos pasos sugeridos (fuera del alcance actual)

- **Recuperar contraseña y verificar el email** de las cuentas locales: requieren un proveedor de correo (Resend, SendGrid, Amazon SES). Mientras tanto, quien no recuerde su contraseña puede entrar con Google si usa el mismo email.
- **Panel de administración web** para renovar accesos y asignar permisos (hoy se hace con `access:extend` y `access:grant`).
- **Progreso por usuario** (videos vistos) y certificado de finalización.
- **Cobro del acceso** (Mercado Pago, Stripe) si los 90 días pasan a ser pagos.
- **Pre-renderizar la landing** para bajar aún más el tiempo de primera carga en móviles.
