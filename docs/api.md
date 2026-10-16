# API

Base: `/api` (en producción, `https://api.sacsevi.com/api`). Todas las respuestas son JSON. La sesión viaja en la cookie httpOnly `sacsevi_sesion`; desde el navegador usá `fetch(url, { credentials: 'include' })`.

Errores con formato uniforme:

```json
{ "error": { "code": "datos_invalidos", "message": "Revisá los datos ingresados.", "campos": { "email": ["Ingresá un email válido."] } } }
```

| Código HTTP | `code` habituales |
| --- | --- |
| 400 | `datos_invalidos`, `json_invalido`, `ruta_invalida` |
| 401 | `no_autenticado`, `credenciales_invalidas`, `usar_google`, `token_stream_invalido` |
| 403 | `origen_no_permitido` |
| 404 | `video_no_encontrado`, `ruta_inexistente` |
| 409 | `email_en_uso` |
| 429 | `demasiadas_solicitudes` |

## Autenticación

### `POST /api/auth/register`
```json
{ "nombre": "Ana Pérez", "email": "ana@empresa.com", "password": "minimo8caracteres", "acepta_privacidad": true }
```
`201` → abre la sesión y devuelve:
```json
{
  "user": { "id": "…", "nombre": "Ana Pérez", "email": "ana@empresa.com", "rol": "usuario", "proveedores": ["local"], "fecha_expiracion": "2027-01-13T23:28:37.779Z", "activo": true, "creado_en": "…" },
  "acceso": { "tiene_acceso": true, "motivo": "acceso_activo", "fecha_expiracion": "2027-01-13T23:28:37.779Z", "dias_restantes": 90, "activo": true, "rol": "usuario", "verificado_en": "…" }
}
```

### `POST /api/auth/login`
`{ "email": "…", "password": "…" }` → `200` con la misma forma. Un usuario vencido puede ingresar (ve el aviso), pero `acceso.tiene_acceso` es `false`.

### `POST /api/auth/logout` → `204`
### `GET /api/auth/me` → `{ user, acceso }` o `{ user: null, acceso: null }` (siempre `200`)

### `GET /api/auth/google` → `302` a Google
### `GET /api/auth/google/callback` → `302` a `FRONTEND_URL/app` (o a `/ingresar?error=google|google_cancelado|google_email|google_no_disponible`)

## Acceso

### `GET /api/access` — checkAccess
```json
{ "tiene_acceso": false, "motivo": "acceso_expirado", "fecha_expiracion": "2026-10-05T12:00:00.000Z", "dias_restantes": 0, "activo": false, "rol": "usuario", "verificado_en": "…" }
```
Regla: `tiene_acceso = fecha actual < fecha_expiracion && activo` (los administradores no vencen).

`motivo`: `acceso_activo`, `acceso_expirado`, `usuario_inactivo`, `permiso_requerido`, `permiso_vencido`.

### `GET /api/access/videos/:id`
Con acceso:
```json
{
  "video_id": "6ad1…",
  "tiene_acceso": true,
  "motivo": "acceso_activo",
  "fecha_expiracion": "2027-01-13T…",
  "dias_restantes": 90,
  "fuentes": [
    { "url": "https://api.sacsevi.com/api/videos/6ad1…/stream?f=0&token=…", "tipo": "video/mp4; codecs=\"avc1.640029, mp4a.40.2\"" },
    { "url": "https://api.sacsevi.com/api/videos/6ad1…/stream?f=1&token=…", "tipo": "video/webm; codecs=\"vp9, opus\"" }
  ],
  "fuentes_expiran_en": "2026-10-16T01:28:38.000Z"
}
```
Sin acceso: `tiene_acceso: false`, el `motivo` y `fuentes: []`. Las URLs vencen a las 2 horas (`STREAM_TOKEN_MINUTES`) o al vencer el acceso del usuario, lo que ocurra primero. Con `STORAGE_DRIVER=s3` son URLs prefirmadas del bucket.

## Videos

### `GET /api/videos`
```json
{ "videos": [ { "id": "…", "slug": "manejo-preventivo", "titulo": "…", "descripcion": "…", "modulo": "Módulo 2 · Manejo preventivo", "orden": 2, "duracion_segundos": 20, "miniatura_url": "https://api.sacsevi.com/api/media/thumbs/manejo-preventivo.jpg", "acceso": "general" } ] }
```
### `GET /api/videos/:id` → `{ "video": { … } }`
### `GET /api/videos/:id/stream?f=0&token=…`
Archivo de video con `Accept-Ranges`, respuestas `206 Partial Content`, `ETag` y `Cache-Control: private`. No usa la cookie: lo autoriza el token.

### `GET /api/media/thumbs/:archivo` — miniaturas públicas (caché 7 días)

## Cuenta (RGPD)

| Ruta | Descripción |
| --- | --- |
| `GET /api/account/export` | Descarga de todos los datos personales (JSON) |
| `PATCH /api/account` | `{ "nombre": "…" }` |
| `DELETE /api/account` | `{ "confirmacion": "ELIMINAR" }` → borra la cuenta y sus permisos (`204`) |

## Límites por IP (configurables)

| Grupo | Límite por defecto (cada 15 min) |
| --- | --- |
| Toda la API | 300 |
| Login | 10 intentos **fallidos** |
| Registro | 10 |
| Streaming y miniaturas | 3000 |

Las respuestas incluyen las cabeceras estándar `RateLimit` y `RateLimit-Policy`.
