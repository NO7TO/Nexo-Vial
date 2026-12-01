# API

Base: `/api` (mismo dominio que el sitio). Todas las respuestas son JSON. La sesión viaja en la cookie httpOnly `nexovial_sesion`; desde el navegador usá `fetch(url, { credentials: 'include' })`.

Errores con formato uniforme:

```json
{ "error": { "code": "datos_invalidos", "message": "Revisá los datos ingresados.", "campos": { "email": ["Ingresá un email válido."] } } }
```

| Código HTTP | `code` habituales |
| --- | --- |
| 400 | `datos_invalidos`, `pago_no_corresponde`, `orden_invalido`, `autodegradacion` |
| 401 | `no_autenticado`, `credenciales_invalidas`, `usar_google`, `token_stream_invalido` |
| 403 | `sin_compra`, `acceso_expirado`, `usuario_inactivo`, `modulo_bloqueado`, `sin_permiso`, `origen_no_permitido` |
| 404 | `modulo_no_encontrado`, `pago_no_encontrado`, `usuario_no_encontrado` |
| 409 | `email_en_uso`, `video_no_visto`, `video_no_disponible`, `sin_preguntas`, `modulo_incompleto` |
| 429 | `demasiadas_solicitudes`, `intento_muy_rapido` |
| 503 | `pagos_no_disponibles`, `bunny_no_configurado` |

## Autenticación

| Ruta | Descripción |
| --- | --- |
| `POST /api/auth/register` | `{ nombre, email, password, acepta_privacidad: true }` → `201 { user, acceso }` |
| `POST /api/auth/login` | `{ email, password }` → `{ user, acceso }` |
| `POST /api/auth/logout` | `204` |
| `GET /api/auth/me` | `{ user, acceso }` o `{ user: null, acceso: null }` |
| `GET /api/auth/google` → `/api/auth/google/callback` | Login con Google (OAuth 2.0 + PKCE). Vuelve a `/app` o a `/ingresar?error=…` |

`acceso` es el resultado de **checkAccess**: `{ tiene_acceso, motivo, fecha_expiracion, dias_restantes, rol }`, con `motivo` = `acceso_activo`, `staff` (instructores y admins: siempre tienen acceso), `sin_compra`, `acceso_expirado` o `usuario_inactivo`. También se consulta con `GET /api/access`.

## Curso (alumnos)

| Ruta | Descripción |
| --- | --- |
| `GET /api/curso` | Público: `curso` (título, precio, moneda, días, `pagos_habilitados`) y temario publicado |
| `GET /api/curso/estado` | `acceso`, `resumen` (`total`, `aprobados`, `porcentaje`, `completo`, `modulo_actual`) y cada módulo con `estado`: `disponible`, `en_curso`, `evaluacion`, `aprobado` o `bloqueado` |
| `GET /api/curso/modulos/:id` | Módulo desbloqueado: datos, preguntas **sin** la respuesta correcta, avance, anterior y siguiente |
| `GET /api/curso/modulos/:id/reproduccion` | `{ tipo: 'bunny', embed_url, expira_en }` (enlace firmado) o `{ tipo: 'local', fuentes, expira_en }` |
| `POST /api/curso/modulos/:id/progreso` | `{ posicion, duracion }` en segundos → `{ posicion_max, duracion, video_visto }`. La posición solo avanza al ritmo del tiempo real |
| `POST /api/curso/modulos/:id/evaluacion` | `{ respuestas: [{ pregunta, opcion }] }` → `{ aprobado, aciertos, total, porcentaje, resultados, siguiente, resumen }` |

Los módulos se numeran entre los publicados (`orden` 1…N) y se desbloquean en ese orden. Para responder hay que haber visto el video (`video_no_visto`) y esperar 3 segundos entre intentos. Si no aprueba, `resultados` solo dice qué preguntas estuvieron mal; al aprobar incluye `opcion_correcta` y `explicacion`. Un módulo sin preguntas se aprueba al terminar el video.

`GET /api/modulos/:id/stream?f=0&token=…` sirve los videos locales (de ejemplo) con soporte de *Range*.

## Pagos

| Ruta | Descripción |
| --- | --- |
| `POST /api/pagos/checkout` | Crea la preferencia de Mercado Pago → `201 { pago_id, url }` |
| `POST /api/pagos/confirmar` | `{ pago_id, payment_id? }` → `{ pago, acceso }`. Lo llama la página de vuelta |
| `GET /api/pagos` | Pagos del usuario |
| `POST /api/webhooks/mercadopago` | Notificaciones de Mercado Pago (firma `x-signature`) |
| `POST /api/webhooks/bunny` | Avisos de Bunny Stream al terminar de procesar un video |

## Panel (instructores y administradores)

| Ruta | Rol | Descripción |
| --- | --- | --- |
| `GET /api/panel/resumen` | staff | Totales y estado de las integraciones (admin: además pagos de 30 días) |
| `GET/POST /api/panel/modulos` | staff | Lista (con aprobaciones) y alta (en borrador, al final) |
| `GET/PATCH /api/panel/modulos/:id` | staff | Detalle con preguntas y respuestas correctas · edición de datos, preguntas (conserva ids) y `publicado` |
| `DELETE /api/panel/modulos/:id` | admin | Borra el módulo y su avance; renumera el resto |
| `POST /api/panel/modulos/orden` | staff | `{ ids: [...] }` con todos los módulos en el orden nuevo |
| `POST /api/panel/modulos/:id/video/subida` | staff | Crea el video en Bunny y devuelve credenciales TUS firmadas para subir desde el navegador |
| `POST /api/panel/modulos/:id/video/sincronizar` | staff | Consulta el estado del video en Bunny |
| `PUT/DELETE /api/panel/modulos/:id/video` | staff | Asignar un video existente (`{ bunny_id }`) · quitar el video |
| `GET /api/panel/bunny/videos?buscar=&pagina=` | staff | Biblioteca de Bunny, indicando qué módulo usa cada video |
| `GET /api/panel/alumnos?buscar=&pagina=` · `GET /api/panel/alumnos/:id` | staff | Alumnos con su avance · detalle por módulo e intentos |
| `GET /api/panel/usuarios?buscar=&rol=&pagina=` | admin | Todas las cuentas |
| `PATCH /api/panel/usuarios/:id` | admin | `{ rol?, activo?, acceso?: { accion: 'extender', dias } \| { accion: 'quitar' } }` |
| `GET /api/panel/pagos` | admin | Últimos 200 pagos |
| `GET/PUT /api/panel/ajustes` | admin | Título, precio, moneda y días de acceso |

## Cuenta (RGPD)

| Ruta | Descripción |
| --- | --- |
| `GET /api/account/export` | Datos personales, avance y pagos (JSON) |
| `PATCH /api/account` | `{ "nombre": "…" }` |
| `DELETE /api/account` | `{ "confirmacion": "ELIMINAR" }` → borra la cuenta y el avance; los pagos quedan sin datos personales (`204`) |

## Límites por IP (configurables)

| Grupo | Límite por defecto (cada 15 min) |
| --- | --- |
| Toda la API | 300 |
| Login | 10 intentos **fallidos** |
| Registro | 10 |
| Streaming y miniaturas | 3000 |

`GET /api/health` devuelve el estado de la API y de la base.
