# RGPD y protección de datos

> Este documento resume las medidas técnicas incluidas. No es asesoramiento legal: la política de privacidad (`/privacidad`) es una plantilla que tiene que revisar un profesional con los datos reales de Nexo Vial.

## Medidas implementadas

| Principio | Cómo se cumple |
| --- | --- |
| **Minimización** | Solo se guardan nombre, email, hash de contraseña o id de Google, rol, fechas de acceso, el avance en el curso (posición del video, intentos y aprobaciones) y los pagos (importe, estado y número de operación). No se guardan fotos, teléfonos, datos de tarjetas ni IPs asociadas a la cuenta. |
| **Transparencia** | Política de privacidad en `/privacidad`, enlazada en el pie, en el registro y junto al botón de Google. |
| **Base legal** | Ejecución del servicio solicitado (art. 6.1.b). Se registra la aceptación de la política (`privacidad.version` y `privacidad.aceptada_en`). |
| **Derecho de acceso y portabilidad** | "Mi cuenta → Descargar mis datos" (`GET /api/account/export`, JSON). |
| **Rectificación** | "Mi cuenta → Datos personales" (`PATCH /api/account`). |
| **Supresión** | "Mi cuenta → Eliminar mi cuenta" (`DELETE /api/account`): borra la cuenta y su avance al instante. Los pagos se conservan sin datos personales (obligación contable). |
| **Limitación del plazo de conservación** | Las cuentas vencidas se desactivan cada noche; con `PURGE_AFTER_DAYS` (recomendado 365) se eliminan automáticamente pasado ese plazo. |
| **Cookies** | Solo técnicas (`nexovial_sesion`, `nexovial_oauth`): no requieren banner de consentimiento. Sin analítica ni publicidad. |
| **Terceros en el navegador** | Fuentes auto-alojadas (sin Google Fonts), sin scripts externos ni trackers. Solo el reproductor de Bunny Stream (iframe, al ver un módulo) y la página de pago de Mercado Pago (al comprar). Content-Security-Policy restrictiva. |
| **Seguridad** | HTTPS + HSTS, bcrypt, cookies httpOnly/Secure/SameSite, protección CSRF (SameSite + Origin), rate limit, validación de entradas, enlaces de video temporales, errores sin detalles internos en producción, logs sin IPs ni tokens. |

## Pendientes para Nexo Vial

- [ ] Completar responsable, identificación fiscal, domicilio y email de privacidad en `frontend/src/config/site.js`.
- [ ] Revisión legal de la política (RGPD si hay usuarios en la UE; Ley N.º 18.331 y Decreto 414/009 en Uruguay).
- [ ] Uruguay: inscribir la base de datos de usuarios ante la URCDP.
- [ ] Firmar o aceptar los acuerdos de encargado de tratamiento (DPA) con los proveedores: MongoDB Atlas, Hostinger (o Render), Bunny Stream y Google. Mercado Pago actúa como responsable de los datos de pago según su propia política.
- [ ] Elegir regiones de alojamiento y documentar las transferencias internacionales.
- [ ] Definir `PURGE_AFTER_DAYS` y reflejarlo en la política.
- [ ] Llevar un registro de actividades de tratamiento y un procedimiento ante brechas de seguridad (notificación a la autoridad en 72 h en la UE).
- [ ] Si más adelante se agrega analítica (Google Analytics, Meta Pixel, etc.), hará falta un banner de consentimiento previo.
