# Despliegue

La forma recomendada es **un solo servicio Node.js**: compila el sitio (React) y la API lo sirve junto con todo lo demás. Sitio, API, webhooks y login con Google quedan en el mismo dominio, así que las cookies de sesión funcionan en todos los navegadores sin configuración extra.

## Hostinger (aplicación web Node.js)

En hPanel → **Sitios web → (tu sitio) → Aplicación Node.js**, conectada al repositorio de GitHub:

| Campo | Valor |
| --- | --- |
| Framework / preset | Other |
| Versión de Node | 24.x |
| Rama | `main` |
| Comando de build | `npm run render:build` |
| Archivo de entrada | `backend/src/server.js` |
| Directorio de salida | (vacío) |

Variables de entorno (no definas `PORT`: la asigna Hostinger):

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | la cadena de MongoDB Atlas |
| `JWT_SECRET` | 48 o más caracteres aleatorios (no la cambies después: cerraría todas las sesiones) |
| `FRONTEND_URL` | `https://tu-dominio` |
| `VITE_SITE_URL` | `https://tu-dominio` (imagen al compartir el enlace en redes y WhatsApp) |
| `STATIC_DIR` | `../frontend/dist` |
| `TRUST_PROXY` | `1` |
| `BCRYPT_ROUNDS` | `10` |
| `SEED_ON_START` | `true`: si la base no tiene módulos, carga los módulos del curso con sus preguntas (en borrador). Si ya hay módulos no hace nada |
| `ADMIN_EMAILS` | tu email (y el de otros administradores, separados por coma) |
| `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_TOKEN_KEY`, `BUNNY_CDN_HOSTNAME`, `BUNNY_WEBHOOK_SECRET` | ver [videos.md](videos.md) |
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | ver [pagos.md](pagos.md) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | ver [google-oauth.md](google-oauth.md) |

Las variables `VITE_*` se leen al compilar: si las cambiás, volvé a desplegar.

### URLs para configurar en los servicios externos

| Servicio | URL |
| --- | --- |
| Bunny Stream → Webhook | `https://tu-dominio/api/webhooks/bunny` |
| Mercado Pago → Webhooks (evento Pagos) | `https://tu-dominio/api/webhooks/mercadopago` |
| Google Auth Platform → URI de redirección | `https://tu-dominio/api/auth/google/callback` |

### Después del primer despliegue

1. Verificá `https://tu-dominio/api/health` → `{"status":"ok","db":"conectada"}`.
2. Ingresá con el email de `ADMIN_EMAILS` (o creá la cuenta con ese email): entrás como administrador y aparece **Panel** en el menú.
3. **Panel → Resumen**: Bunny Stream y Mercado Pago tienen que figurar como configurados.
4. **Panel → Cursos**: nombre, descripción, precio, moneda y días de acceso de cada curso (y los cursos nuevos).
5. **Panel → Módulos**: elegí el curso, subí el video de cada módulo, revisá las preguntas y publicalos.
6. Hacé una compra de prueba ([pagos.md](pagos.md#3-probar-antes-de-vender)).

### Si la base ya tenía datos de la versión de un solo curso

Al iniciar, la API pasa los datos sola (y una sola vez) al esquema de varios cursos:

- Crea el primer curso con el nombre, el precio, la moneda y los días que estaban en **Panel → Ajustes** (o en `CURSO_*` si nunca se guardaron), publicado.
- Le asigna todos los módulos y los pagos existentes.
- El vencimiento de cada alumno pasa a ser su acceso a ese curso (con la misma fecha). Los alumnos que la versión anterior había desactivado solo por vencer quedan con la cuenta activa (y el acceso vencido); los desactivados a mano siguen desactivados.

No hay que hacer nada: en el log aparece `Migración a varios cursos` con lo que pasó. Después, el nombre y el precio se cambian desde **Panel → Cursos**.

### Si la base ya tenía datos de la versión anterior (SACSEVI)

- Al iniciar, las cuentas con rol `usuario` pasan a `alumno` y conservan la fecha de vencimiento que tenían: quienes se registraron antes ven el curso hasta esa fecha sin pagar. Si no querés eso, quitales el acceso desde **Panel → Alumnos → Gestión**.
- La colección `videos` de la versión anterior ya no se usa; se puede borrar desde Atlas.
- Como la base no tiene módulos, `SEED_ON_START=true` carga los del curso la primera vez.

## Probar antes de publicar

Para revisar la nueva versión sin tocar el sitio publicado, creá un servicio aparte (por ejemplo un *Web Service* gratuito de Render) desde la rama que quieras probar, con **otra base de datos**: en `MONGODB_URI` cambiá el nombre de la base (`…mongodb.net/nexovial_prueba?…`).

| Campo en Render | Valor |
| --- | --- |
| Build Command | `npm run render:build` |
| Start Command | `npm run render:start` |
| Health Check Path | `/api/health` |

Mismas variables que en Hostinger, con `NODE_VERSION=24`. `FRONTEND_URL` se puede omitir: se usa la URL del servicio (`*.onrender.com`). El plan gratuito se duerme tras 15 minutos sin visitas (la primera visita tarda alrededor de un minuto).

## Referencia de variables (API)

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `NODE_ENV` | `production` en el servidor | `development` |
| `MONGODB_URI` | Base de datos | `mongodb://127.0.0.1:27017/nexovial` |
| `JWT_SECRET` | Firma las sesiones (obligatoria en producción) | — |
| `FRONTEND_URL` | URL pública del sitio | `http://localhost:5173` |
| `PUBLIC_API_URL` | URL pública de la API, solo si está en otro dominio | igual a `FRONTEND_URL` |
| `STATIC_DIR` | Sirve el build del sitio desde la API | — |
| `TRUST_PROXY` | Proxies delante de la API (IP real para el rate limit) | `0` |
| `ADMIN_EMAILS` | Emails que entran como administradores | — |
| `ACCESS_DAYS` | Días de acceso del primer curso (después, Panel → Cursos) | `90` |
| `CURSO_TITULO`, `CURSO_PRECIO`, `CURSO_MONEDA` | Datos del primer curso, si la base no tiene ninguno (después, Panel → Cursos) | — / `0` / `UYU` |
| `VIDEO_MINIMO_VISTO` | % del video que hay que ver para habilitar la evaluación | `90` |
| `BUNNY_*` | Videos ([videos.md](videos.md)) | — |
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `MP_STATEMENT_DESCRIPTOR` | Pagos ([pagos.md](pagos.md)) | — / — / `NEXOVIAL` |
| `GOOGLE_*` | Login con Google | — |
| `SEED_ON_START` | Si la base no tiene módulos, crea el primer curso y le carga el contenido | `false` |
| `ENABLE_CRON`, `CRON_EXPIRE_SCHEDULE`, `CRON_TZ` | Tarea nocturna de vencimientos | `true`, `0 3 * * *`, Montevideo |
| `PURGE_AFTER_DAYS` | Elimina las cuentas de alumnos con todos sus accesos vencidos (y sin ingresar) hace más de N días (0 = nunca) | `0` |
| `BCRYPT_ROUNDS` | Costo del hash de contraseñas | `12` |
| `REDIS_URL` | Rate limit compartido entre varias instancias | — |

La lista completa con comentarios está en `backend/.env.example`.

## Otras arquitecturas

- **Sitio y API separados** (por ejemplo sitio en Netlify/Vercel y API en Render, con `render.yaml`): usá subdominios del mismo dominio (`nexovial.com` y `api.nexovial.com`) para que las cookies sean de primera parte. En la API definí `PUBLIC_API_URL`; en el sitio, `VITE_API_URL=https://api.nexovial.com/api`. Las URLs de los webhooks y de Google pasan a ser las de la API.
- **Varias instancias de la API**: la sesión vive en una cookie firmada, así que cualquier instancia atiende cualquier pedido. Definí `REDIS_URL` para compartir el rate limit y dejá la tarea nocturna en una sola instancia (`ENABLE_CRON=false` en el resto, o un cron externo con `npm run job:expire`).
- **Docker**: `backend/Dockerfile`, con `STATIC_DIR` apuntando al build del sitio para servir todo desde un contenedor.
