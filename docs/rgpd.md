# RGPD y protección de datos

> Este documento resume las medidas técnicas incluidas. No es asesoramiento legal: la política de privacidad (`/privacidad`) es una plantilla que tiene que revisar un profesional con los datos reales de SACSEVI.

## Medidas implementadas

| Principio | Cómo se cumple |
| --- | --- |
| **Minimización** | Solo se guardan nombre, email, hash de contraseña o id de Google, fechas de acceso y permisos. No se guardan fotos, teléfonos ni IPs asociadas a la cuenta. |
| **Transparencia** | Política de privacidad en `/privacidad`, enlazada en el pie, en el registro y junto al botón de Google. |
| **Base legal** | Ejecución del servicio solicitado (art. 6.1.b). Se registra la aceptación de la política (`privacidad.version` y `privacidad.aceptada_en`). |
| **Derecho de acceso y portabilidad** | "Mi cuenta → Descargar mis datos" (`GET /api/account/export`, JSON). |
| **Rectificación** | "Mi cuenta → Datos personales" (`PATCH /api/account`). |
| **Supresión** | "Mi cuenta → Eliminar mi cuenta" (`DELETE /api/account`): borra la cuenta y sus permisos al instante. |
| **Limitación del plazo de conservación** | Las cuentas vencidas se desactivan cada noche; con `PURGE_AFTER_DAYS` (recomendado 365) se eliminan automáticamente pasado ese plazo. |
| **Cookies** | Solo técnicas (`sacsevi_sesion`, `sacsevi_oauth`): no requieren banner de consentimiento. Sin analítica ni publicidad. |
| **Sin terceros en el navegador** | Fuentes auto-alojadas (sin Google Fonts), sin scripts externos, sin trackers. Content-Security-Policy restrictiva. |
| **Seguridad** | HTTPS + HSTS, bcrypt, cookies httpOnly/Secure/SameSite, protección CSRF (SameSite + Origin), rate limit, validación de entradas, enlaces de video temporales, errores sin detalles internos en producción, logs sin IPs ni tokens. |

## Pendientes para SACSEVI

- [ ] Completar responsable, identificación fiscal, domicilio y email de privacidad en `frontend/src/config/site.js`.
- [ ] Revisión legal de la política (RGPD si hay usuarios en la UE; Ley N.º 18.331 y Decreto 414/009 en Uruguay).
- [ ] Uruguay: inscribir la base de datos de usuarios ante la URCDP.
- [ ] Firmar los acuerdos de encargado de tratamiento (DPA) con los proveedores: MongoDB Atlas, Render/Netlify/Vercel, Cloudflare/AWS. Todos ofrecen DPA estándar con cláusulas contractuales tipo.
- [ ] Elegir regiones de alojamiento y documentar las transferencias internacionales.
- [ ] Definir `PURGE_AFTER_DAYS` y reflejarlo en la política.
- [ ] Llevar un registro de actividades de tratamiento y un procedimiento ante brechas de seguridad (notificación a la autoridad en 72 h en la UE).
- [ ] Si más adelante se agrega analítica (Google Analytics, Meta Pixel, etc.), hará falta un banner de consentimiento previo.
