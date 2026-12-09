# API

Base: `/api` (mismo dominio que el sitio). Todas las respuestas son JSON. La sesión viaja en la cookie httpOnly `nexovial_sesion`; desde el navegador usá `fetch(url, { credentials: 'include' })`.

Errores con formato uniforme:

```json
{ "error": { "code": "datos_invalidos", "message": "Revisá los datos ingresados.", "campos": { "email": ["Ingresá un email válido."] } } }
```

| Código HTTP | `code` habituales |
| --- | --- |
| 400 | `datos_invalidos`, `pago_no_corresponde`, `orden_invalido`, `autodegradacion`, `autoeliminacion`, `enlace_invalido`, `contrasena_incorrecta` |
| 401 | `no_autenticado`, `credenciales_invalidas`, `usar_google`, `cuenta_sin_activar`, `token_stream_invalido` |
| 403 | `sin_compra`, `acceso_expirado`, `usuario_inactivo`, `modulo_bloqueado`, `sin_permiso`, `origen_no_permitido` |
| 404 | `curso_no_encontrado`, `modulo_no_encontrado`, `pago_no_encontrado`, `usuario_no_encontrado`, `alumno_no_encontrado`, `sin_cursos` |
| 409 | `email_en_uso`, `cuenta_invitada`, `cuenta_activa`, `no_es_instructor`, `pago_en_curso`, `video_no_visto`, `video_no_disponible`, `sin_preguntas`, `modulo_incompleto`, `precio_no_definido`, `curso_gratis`, `slug_en_uso`, `curso_con_modulos`, `curso_con_alumnos`, `curso_con_pagos`, `curso_con_cupos` |
| 429 | `demasiadas_solicitudes`, `intento_muy_rapido` |
| 503 | `pagos_no_disponibles`, `bunny_no_configurado`, `email_no_configurado` |

Los `403` de un módulo (`sin_compra`, `acceso_expirado`, `modulo_bloqueado`…) traen además `curso` con la dirección del curso (para ofrecer comprarlo o volver a él).

## Autenticación

| Ruta | Descripción |
| --- | --- |
| `POST /api/auth/register` | `{ nombre, email, password, acepta_privacidad: true }` → `201 { user, cuenta }` |
| `POST /api/auth/login` | `{ email, password }` → `{ user, cuenta }` |
| `POST /api/auth/logout` | `204` |
| `GET /api/auth/me` | `{ user, cuenta }` o `{ user: null, cuenta: null }` |
| `GET /api/auth/google` → `/api/auth/google/callback` | Login con Google (OAuth 2.0 + PKCE). Vuelve a `/app` (los instructores, a `/instructor`) o a `/ingresar?error=…` |
| `POST /api/auth/olvide` | `{ email }` → `{ ok: true, minutos }` exista o no la cuenta; si existe, le manda el enlace (como máximo uno por minuto). `503 email_no_configurado` sin SMTP |
| `POST /api/auth/restablecer/verificar` | `{ token }` → `{ valido: true, email, nombre, activacion, requiere_privacidad, instructor }` o `{ valido: false }`. `activacion`: cuenta creada por un instructor que todavía no se usó (`instructor` es quien la anotó) |
| `POST /api/auth/restablecer` | `{ token, password, nombre?, acepta_privacidad? }` → `{ user, cuenta }` con la sesión abierta. Invalida el enlace y cierra las demás sesiones. `acepta_privacidad: true` es obligatorio si la cuenta todavía no aceptó la política (las invitadas); `nombre`, solo al activar. `400 enlace_invalido` si venció o ya se usó |

`cuenta` es el estado de la cuenta: `{ rol, activo, staff }` (`rol`: `alumno`, `instructor`, `editor` o `admin`; `staff` = editor o admin). El acceso es **por curso**.

El enlace para restablecer la contraseña es `https://tu-dominio/restablecer#token=…` (43 caracteres, un solo uso); el de las cuentas que creó un instructor y todavía no se activaron, `https://tu-dominio/activar#token=…` (vence a los 7 días). El código va en el fragmento (`#`) y la API lo recibe siempre en el cuerpo del pedido, nunca en una URL; en la base se guarda solo su hash SHA-256. Cambiar la contraseña (por enlace, desde Mi cuenta o con `npm run user:password`) cierra todas las sesiones abiertas de esa cuenta.

## Cursos

Cada curso tiene su nombre, su dirección (`slug`, la que se ve en `/cursos/<slug>`), su descripción, su precio, su moneda y sus días de acceso, y se compra por separado. Un curso marcado como `gratis` se cursa con solo tener cuenta. Precio 0 sin `gratis` significa precio sin definir: no se vende.

El acceso a cada curso es el resultado de **checkAccess** para ese curso: `{ tiene_acceso, motivo, fecha_expiracion, dias_restantes, gratis, rol }`, con `motivo` = `acceso_activo`, `curso_gratis`, `staff` (editores y admins: siempre tienen acceso; los instructores no), `sin_compra`, `acceso_expirado` o `usuario_inactivo` (cuenta desactivada por un administrador). `GET /api/access` lo devuelve para todos los cursos publicados.

| Ruta | Descripción |
| --- | --- |
| `GET /api/cursos` | Público: cursos publicados con `modulos`, `duracion_segundos`, `pagos_habilitados` y `temario` (módulos publicados, sin preguntas) |
| `GET /api/cursos/:slug` | Público: un curso y su temario (los borradores solo los ven instructores y admins) |
| `GET /api/cursos/mios` | Con sesión: cada curso con `acceso` y `resumen` del avance, más `cuenta` (staff: también los borradores) |
| `GET /api/cursos/:slug/estado` | `curso`, `acceso`, `resumen` (`total`, `aprobados`, `porcentaje`, `completo`, `modulo_actual`) y cada módulo con `estado`: `disponible`, `en_curso`, `evaluacion`, `aprobado` o `bloqueado` |

## Módulos (alumnos)

| Ruta | Descripción |
| --- | --- |
| `GET /api/modulos/:id` | Módulo desbloqueado: su `curso`, datos, preguntas **sin** la respuesta correcta, avance, anterior y siguiente |
| `GET /api/modulos/:id/reproduccion` | `{ tipo: 'bunny', embed_url, expira_en }` (enlace firmado) o `{ tipo: 'local', fuentes, expira_en }`. No dura más que el acceso al curso |
| `POST /api/modulos/:id/progreso` | `{ posicion, duracion }` en segundos → `{ posicion_max, duracion, video_visto }`. La posición solo avanza al ritmo del tiempo real |
| `POST /api/modulos/:id/evaluacion` | `{ respuestas: [{ pregunta, opcion }] }` → `{ aprobado, aciertos, total, porcentaje, resultados, siguiente, resumen }` |

Cada pedido exige acceso vigente al curso del módulo. Los módulos se numeran entre los publicados de su curso (`orden` 1…N) y se desbloquean en ese orden. Para responder hay que haber visto el video (`video_no_visto`) y esperar 3 segundos entre intentos. Si no aprueba, `resultados` solo dice qué preguntas estuvieron mal; al aprobar incluye `opcion_correcta` y `explicacion`. Un módulo sin preguntas se aprueba al terminar el video.

`GET /api/modulos/:id/stream?f=0&token=…` sirve los videos locales (de ejemplo) con soporte de *Range*.

## Pagos

| Ruta | Descripción |
| --- | --- |
| `POST /api/pagos/checkout` | `{ curso }` (dirección o id) → crea la preferencia de Mercado Pago con el precio y los días de ese curso → `201 { pago_id, url }` |
| `POST /api/pagos/confirmar` | `{ pago_id, payment_id? }` → `{ pago, curso, acceso }`. Lo llama la página de vuelta |
| `GET /api/pagos` | Pagos del usuario (con su curso) |
| `POST /api/webhooks/mercadopago` | Notificaciones de Mercado Pago (firma `x-signature`) |
| `POST /api/webhooks/bunny` | Avisos de Bunny Stream al terminar de procesar un video |

## Instructores (escuelas)

Solo para cuentas con rol `instructor` y activas (`403 usuario_inactivo` si un admin la desactivó).

| Ruta | Descripción |
| --- | --- |
| `GET /api/instructor` | `{ cursos: [{ …, se_puede_comprar, cupos_disponibles, cupos_asignados }], alumnos: [{ id, nombre, email, pendiente_activacion, activo, ultimo_login, cursos: [{ id, slug, titulo, acceso, aprobados, total }] }], pagos_en_curso, pagos_habilitados, email_habilitado }`. De cada alumno, solo los cursos en los que lo anotó este instructor |
| `POST /api/instructor/inscripciones` | `{ curso, alumnos: [{ nombre, email }] }` (hasta 50; los emails repetidos cuentan una vez) → `201 { inscriptos, pendientes, pago, error_pago, pagos_habilitados }`. Usa primero los cupos disponibles; a los que no tienen cupo los paga en ese momento (`pago: { pago_id, url }` de Mercado Pago) y se anotan cuando se aprueba. Cuenta nueva: pendiente de activación, con invitación por email. Cuenta existente: se le suma el curso y se le avisa. En un curso gratis no se usan cupos |
| `POST /api/instructor/cupos` | `{ curso, cantidad }` (1 a 200) → `201 { pago_id, url }`: compra de accesos para usar más adelante |
| `POST /api/instructor/pagos/:id/reintentar` | Un pago de cupos rechazado o sin terminar: crea otro con la misma cantidad y los mismos alumnos → `201 { pago_id, url }`. `409 pago_en_curso` si ya se aprobó o está en proceso |
| `GET /api/instructor/alumnos/:id` | Avance del alumno (módulo por módulo) en los cursos en los que lo anotó. `404 alumno_no_encontrado` si no es suyo |
| `POST /api/instructor/alumnos/:id/invitacion` | Solo si todavía no activó su cuenta (`409 cuenta_activa`): `{ enviar: true }` reenvía la invitación por email; `{}` devuelve `{ url, expira_en }` para copiarla |
| `PATCH /api/instructor/alumnos/:id` | `{ nombre?, email? }`: corrige los datos de una cuenta que todavía no se activó; si cambia el email, la invitación anterior deja de servir y se manda una nueva |

Cada cupo es un acceso a un curso: al anotar a un alumno se asigna y le suma los días del curso (si ya tenía acceso vigente, se suman al vencimiento). Los cupos no vencen. Si se reembolsa el pago, se anulan sus cupos y a los alumnos se les descuentan esos días.

## Panel (editores y administradores)

| Ruta | Rol | Descripción |
| --- | --- | --- |
| `GET /api/panel/resumen` | staff | Totales (cursos, módulos, alumnos, accesos vigentes) y estado de las integraciones (admin: además pagos de 30 días) |
| `GET /api/panel/cursos` · `GET /api/panel/cursos/:id` | staff | Cursos con sus módulos y accesos vigentes. El detalle trae `eliminacion: { posible, code, motivo, pagos_sin_completar }` |
| `POST /api/panel/cursos` | admin | `{ titulo, descripcion?, gratis?, precio?, moneda?, dias_acceso? }` → curso nuevo en borrador (la dirección sale del título) |
| `PATCH /api/panel/cursos/:id` | admin | `{ titulo?, descripcion?, slug?, gratis?, precio?, moneda?, dias_acceso?, publicado? }`. Cambiar el título no cambia la dirección |
| `DELETE /api/panel/cursos/:id` | admin | Solo cursos sin módulos, alumnos, cobros ni cupos de instructores (`curso_con_modulos`, `curso_con_alumnos`, `curso_con_pagos`, `curso_con_cupos`). Las compras que se iniciaron y nunca se pagaron (pendientes sin `payment_id`) no lo impiden: se borran con el curso |
| `POST /api/panel/cursos/orden` | admin | `{ ids: [...] }` con todos los cursos en el orden nuevo |
| `GET /api/panel/modulos?curso=` | staff | Módulos de un curso (sin `curso`: el primero), con aprobaciones, más la lista de `cursos` |
| `POST /api/panel/modulos` | staff | `{ curso, titulo, seccion?, descripcion? }` → en borrador, al final de ese curso |
| `GET/PATCH /api/panel/modulos/:id` | staff | Detalle con preguntas y respuestas correctas · edición de datos, preguntas (conserva ids) y `publicado`. Con `{ curso }` lo mueve a otro curso (queda al final) |
| `DELETE /api/panel/modulos/:id` | admin | Borra el módulo y su avance; renumera su curso |
| `POST /api/panel/modulos/orden` | staff | `{ curso, ids: [...] }` con todos los módulos del curso en el orden nuevo |
| `POST /api/panel/modulos/publicar-listos` | staff | `{ curso? }` publica los borradores con el video listo |
| `POST /api/panel/modulos/:id/video/subida` | staff | Crea el video en Bunny y devuelve credenciales TUS firmadas para subir desde el navegador |
| `POST /api/panel/modulos/:id/video/sincronizar` | staff | Consulta el estado del video en Bunny |
| `PUT/DELETE /api/panel/modulos/:id/video` | staff | Asignar un video existente (`{ bunny_id }`) · quitar el video |
| `GET /api/panel/bunny/videos?buscar=&pagina=` | staff | Biblioteca de Bunny, indicando qué módulo (y de qué curso) usa cada video |
| `GET /api/panel/bunny/asignacion?curso=` · `POST /api/panel/bunny/asignacion` | staff | Propuesta para asignar toda la biblioteca a los módulos de un curso · `{ curso, asignaciones: [...] }` la aplica |
| `GET /api/panel/alumnos?curso=&buscar=&pagina=&todos=1` · `GET /api/panel/alumnos/:id` | staff | Alumnos de un curso con su acceso y avance (con `todos=1`, también los que no lo tienen) · ficha con acceso, avance e intentos en cada curso, `anotado_por` (instructores que lo anotaron) y, si es instructor, `instructor: { alumnos, cupos }` |
| `GET /api/panel/usuarios?buscar=&rol=&pagina=` | admin | Todas las cuentas, con `cursos_vigentes` |
| `PATCH /api/panel/usuarios/:id` | admin | `{ rol?, activo?, acceso?: { accion: 'extender', curso, dias } \| { accion: 'quitar', curso } }` |
| `DELETE /api/panel/usuarios/:id` | admin | Elimina la cuenta con sus datos, igual que `DELETE /api/account`: avance, accesos, vínculos con instructores y cupos sin usar; los pagos quedan sin datos personales y se la quita de las listas de alumnos de los pagos de cupos (`204`). La cuenta propia no: `400 autoeliminacion` |
| `POST /api/panel/usuarios/:id/cupos` | admin | Instructores: `{ curso, accion: 'agregar' \| 'quitar', cantidad }` (hasta 500). Agrega cupos (pagos por transferencia, cortesías) o anula los disponibles → `{ cupos: { disponibles, asignados }, cambiados }`. `409 no_es_instructor` |
| `POST /api/panel/usuarios/:id/restablecer` | admin | Enlace para elegir una contraseña nueva, válido 24 horas: `{}` → `{ url, expira_en }` · `{ enviar: true }` se lo manda por email → `{ enviado: true, email, expira_en }` |
| `GET /api/panel/pagos` | admin | Últimos 200 pagos, con su curso |

## Cuenta (RGPD)

| Ruta | Descripción |
| --- | --- |
| `GET /api/account/export` | Datos personales, accesos a cursos, avance y pagos (JSON) |
| `PATCH /api/account` | `{ "nombre": "…" }` |
| `POST /api/account/contrasena` | `{ actual, nueva }` (sin `actual` si la cuenta es solo de Google: crea la contraseña) → `{ user, cuenta }`. Cierra las sesiones de los otros dispositivos y renueva la de este. `400 contrasena_incorrecta` |
| `DELETE /api/account` | `{ "confirmacion": "ELIMINAR" }` → borra la cuenta y el avance; los pagos quedan sin datos personales (`204`). Un admin puede hacer lo mismo con otra cuenta desde el panel (`DELETE /api/panel/usuarios/:id`) |

## Límites por IP (configurables)

| Grupo | Límite por defecto (cada 15 min) |
| --- | --- |
| Toda la API | 300 |
| Login | 10 intentos **fallidos** |
| Registro | 10 |
| Contraseña olvidada (pedir, verificar y usar enlaces) | 10 |
| Streaming y miniaturas | 3000 |

`GET /api/health` devuelve el estado de la API y de la base.
