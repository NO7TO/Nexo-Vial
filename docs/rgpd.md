# RGPD y protección de datos

> Este documento resume las medidas técnicas incluidas. No es asesoramiento legal: la política de privacidad (`/privacidad`) es una plantilla que tiene que revisar un profesional con los datos reales de Nexo Vial.

## Medidas implementadas

| Principio | Cómo se cumple |
| --- | --- |
| **Minimización** | Solo se guardan nombre, email, hash de contraseña o id de Google, rol, el vencimiento del acceso a cada curso, el avance en los cursos (posición del video, intentos y aprobaciones) los pagos (importe, estado y número de operación) y, mientras haya un pedido de contraseña nueva pendiente, el hash del enlace y su vencimiento. Para los instructores: los cupos que compraron y qué alumnos anotaron en qué cursos. No se guardan fotos, teléfonos, datos de tarjetas ni IPs asociadas a la cuenta. |
| **Transparencia** | Política de privacidad en `/privacidad`, enlazada en el pie, en el registro y junto al botón de Google. |
| **Base legal** | Ejecución del servicio solicitado (art. 6.1.b). Se registra la aceptación de la política (`privacidad.version` y `privacidad.aceptada_en`). |
| **Derecho de acceso y portabilidad** | "Mi cuenta → Descargar mis datos" (`GET /api/account/export`, JSON). |
| **Rectificación** | "Mi cuenta → Datos personales" (`PATCH /api/account`). |
| **Emails** | Solo transaccionales: el enlace para restablecer la contraseña (cuando la persona lo pide o un administrador se lo manda), la invitación a quien anota un instructor y el aviso de curso nuevo a quien ya tenía cuenta. Sin listas de correo ni publicidad. |
| **Instructores** | Un instructor ve, de cada alumno que anotó, el nombre, el email, el último ingreso y el avance **solo en los cursos en los que lo anotó** (no en los que compró por su cuenta). La cuenta que crea un instructor queda pendiente hasta que la persona la activa con la invitación, y ahí acepta la política de privacidad; quien ya tenía cuenta recibe un aviso por email. El export de datos incluye qué instructores te anotaron (y, para los instructores, sus alumnos y cupos). Al eliminar una cuenta se borran esos vínculos. |
| **Supresión** | "Mi cuenta → Eliminar mi cuenta" (`DELETE /api/account`): borra la cuenta, sus accesos y su avance al instante. Si alguien lo pide por email, un administrador lo hace desde **Panel → Usuarios → la ficha → Eliminar usuario**, con el mismo resultado. Los pagos se conservan sin datos personales (obligación contable), y si un instructor había anotado a esa persona al comprar cupos, se la quita de la lista de ese pago. |
| **Limitación del plazo de conservación** | El acceso a cada curso vence solo en su fecha. Con `PURGE_AFTER_DAYS` (recomendado 365), cada noche se eliminan las cuentas de alumnos cuyos accesos vencieron todos hace más de ese plazo y que no volvieron a ingresar. |
| **Cookies** | Solo técnicas (`nexovial_sesion`, `nexovial_oauth`): no requieren banner de consentimiento. Sin analítica ni publicidad. En el navegador se guardan además dos preferencias sin datos personales: la marca de sesión y el tema claro u oscuro elegido (`nexovial_tema`); y, solo mientras se elige una contraseña nueva, el código del enlace en la pestaña (`nexovial:restablecer`, en `sessionStorage`), que se borra al terminar. |
| **Terceros en el navegador** | Fuentes auto-alojadas (sin Google Fonts), sin scripts externos ni trackers. Solo el reproductor de Bunny Stream (iframe, al ver un módulo) y la página de pago de Mercado Pago (al comprar). Content-Security-Policy restrictiva. |
| **Seguridad** | HTTPS + HSTS, bcrypt, cookies httpOnly/Secure/SameSite, protección CSRF (SameSite + Origin), rate limit, validación de entradas, enlaces de video temporales, enlaces para restablecer la contraseña de un solo uso, con vencimiento y guardados como hash SHA-256 (el código va después de `#`, así que no llega a los registros del servidor), cambio de contraseña que cierra todas las sesiones abiertas, errores sin detalles internos en producción, logs sin IPs ni tokens. |

## Pendientes para Nexo Vial

- [ ] Completar responsable, identificación fiscal, domicilio y email de privacidad en `frontend/src/config/site.js`.
- [ ] Revisión legal de la política (RGPD si hay usuarios en la UE; Ley N.º 18.331 y Decreto 414/009 en Uruguay).
- [ ] Uruguay: inscribir la base de datos de usuarios ante la URCDP.
- [ ] Firmar o aceptar los acuerdos de encargado de tratamiento (DPA) con los proveedores: MongoDB Atlas, Hostinger (alojamiento y correo; o Render), Bunny Stream y Google. Mercado Pago actúa como responsable de los datos de pago según su propia política.
- [ ] Elegir regiones de alojamiento y documentar las transferencias internacionales.
- [ ] Definir `PURGE_AFTER_DAYS` y reflejarlo en la política.
- [ ] Llevar un registro de actividades de tratamiento y un procedimiento ante brechas de seguridad (notificación a la autoridad en 72 h en la UE).
- [ ] Si más adelante se agrega analítica (Google Analytics, Meta Pixel, etc.), hará falta un banner de consentimiento previo.
