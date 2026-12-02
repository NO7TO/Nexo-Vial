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
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | ver [Email](#email-contraseñas-e-invitaciones) más abajo |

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
3. **Panel → Resumen**: Bunny Stream, Mercado Pago y Email tienen que figurar como configurados.
4. **Panel → Cursos**: nombre, descripción, precio, moneda y días de acceso de cada curso (y los cursos nuevos).
5. **Panel → Módulos**: elegí el curso, subí el video de cada módulo, revisá las preguntas y publicalos.
6. Escuelas o instructores que compran para sus alumnos: **Panel → Usuarios** → la cuenta → rol **Instructor**.
7. Hacé una compra de prueba ([pagos.md](pagos.md#3-probar-antes-de-vender)).

### Email (contraseñas e invitaciones)

El sitio manda emails solo para las cuentas: el enlace para elegir una contraseña nueva («¿Olvidaste tu contraseña?» en la página de ingreso, o **Enviar enlace por email** desde el panel), la invitación a los alumnos que anota un instructor (para que elijan su contraseña) y el aviso a los que ya tenían cuenta. Se envían con un correo de `nexovial.site` en Hostinger:

1. En hPanel → **Emails** → `nexovial.site`, creá una cuenta solo para el sitio, por ejemplo `no-responder@nexovial.site`, con una contraseña larga. (Puede ser una cuenta que ya tengas, pero si después le cambiás la contraseña, el sitio deja de mandar emails hasta que actualices `SMTP_PASS`.)
2. En la aplicación Node.js, agregá estas variables y volvé a desplegar:

   | Variable | Valor |
   | --- | --- |
   | `SMTP_HOST` | `smtp.hostinger.com` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | `no-responder@nexovial.site` (la dirección completa) |
   | `SMTP_PASS` | la contraseña de ese correo (escribila solo ahí: nunca en el repositorio ni en un chat) |
   | `EMAIL_FROM` | opcional: `Nexo Vial <no-responder@nexovial.site>` (es el valor por defecto) |

   Los datos exactos del servidor están en hPanel → **Emails** → la cuenta → **Configurar en dispositivos** (o *Detalles de configuración*).
3. **Panel → Resumen** → *Email (contraseñas e invitaciones)* tiene que decir **Configurado**. Probalo con tu email desde **Ingresar → ¿Olvidaste tu contraseña?**.
4. Si el email llega a spam, revisá en hPanel → **Emails** que el dominio tenga los registros SPF, DKIM y DMARC (Hostinger los ofrece con un botón cuando faltan).

Cómo funcionan los enlaces: vencen (1 hora los pedidos desde el sitio, `RESET_MINUTOS`; 24 horas los del panel), sirven una sola vez y pedir uno nuevo anula el anterior. En la base se guarda solo un hash, y el enlace lleva el código después de `#`, así que no queda en los registros del hosting. Al elegir la contraseña nueva se cierran las sesiones abiertas en los otros dispositivos.

Sin el email configurado todo lo demás funciona: la página «¿Olvidaste tu contraseña?» pide escribirle al contacto del sitio, un administrador genera el enlace desde el panel y se lo manda a la persona, y los instructores copian la invitación de cada alumno nuevo desde **Mis alumnos**.

### Si alguien no puede ingresar

- **La persona**: **Ingresar → ¿Olvidaste tu contraseña?** (necesita el email configurado).
- **Un administrador**: **Panel → Usuarios** (o **Alumnos**) → la persona → *Gestión* → **Contraseña**: **Enviar enlace por email**, o **Generar enlace** y mandárselo por WhatsApp con el botón **Copiar**. Sirve también para cuentas creadas con Google que quieran entrar con contraseña.
- **Si el administrador no puede entrar**: si su email está en `ADMIN_EMAILS` y es una cuenta de Google, **Continuar con Google** lo deja entrar sin contraseña. Si no, desde una computadora con el repositorio y la `MONGODB_URI` de producción: `npm run user:password --prefix backend -- persona@mail.com` (pide la contraseña nueva sin mostrarla y cierra las sesiones abiertas).

### Instructores y editores

Desde diciembre de 2026, **Instructor** es el rol de las escuelas o instructores de manejo que compran accesos para sus alumnos y los anotan desde **Mis alumnos** (ver [pagos.md](pagos.md#compras-de-los-instructores-escuelas)). Las cuentas que tenían el rol «instructor» de antes (el equipo que carga módulos y videos) pasan solas, una sola vez al iniciar, a **Editor**, con los mismos permisos que tenían; en el log aparece `Migración: … pasaron del rol "instructor" a "editor"`.

Para habilitar a una escuela: que cree su cuenta en el sitio, y en **Panel → Usuarios → (la cuenta) → Gestión → Rol** elegí **Instructor**. Si paga por transferencia, ahí mismo le agregás los cupos.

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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Correo que manda los enlaces para restablecer la contraseña | — / `465` / — / — |
| `SMTP_SECURE` | SSL directo (`true`) o STARTTLS (`false`) | `true` con el puerto 465 |
| `EMAIL_FROM` | Remitente de los emails | `Nexo Vial <SMTP_USER>` |
| `RESET_MINUTOS` | Minutos que dura el enlace de «¿Olvidaste tu contraseña?» (los del panel, 24 horas) | `60` |
| `EMAIL_LOG` | Solo desarrollo: sin SMTP, muestra los emails en el log en vez de mandarlos (en producción se ignora) | `false` |
| `REDIS_URL` | Rate limit compartido entre varias instancias | — |

La lista completa con comentarios está en `backend/.env.example`.

## Otras arquitecturas

- **Sitio y API separados** (por ejemplo sitio en Netlify/Vercel y API en Render, con `render.yaml`): usá subdominios del mismo dominio (`nexovial.com` y `api.nexovial.com`) para que las cookies sean de primera parte. En la API definí `PUBLIC_API_URL`; en el sitio, `VITE_API_URL=https://api.nexovial.com/api`. Las URLs de los webhooks y de Google pasan a ser las de la API.
- **Varias instancias de la API**: la sesión vive en una cookie firmada, así que cualquier instancia atiende cualquier pedido. Definí `REDIS_URL` para compartir el rate limit y dejá la tarea nocturna en una sola instancia (`ENABLE_CRON=false` en el resto, o un cron externo con `npm run job:expire`).
- **Docker**: `backend/Dockerfile`, con `STATIC_DIR` apuntando al build del sitio para servir todo desde un contenedor.
