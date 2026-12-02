// Envío de emails (por ahora, el enlace para restablecer la contraseña) por SMTP.
// Con el correo de nexovial.site en Hostinger: SMTP_HOST=smtp.hostinger.com, SMTP_PORT=465.
import nodemailer from 'nodemailer';
import { HttpError } from '../utils/httpError.js';

/**
 * `transport`: para los tests (objeto con sendMail). Sin SMTP configurado y con EMAIL_LOG=true
 * (solo fuera de producción), el email se muestra en el log en lugar de enviarse.
 */
export function createEmailService(config, { transport = null, logger } = {}) {
  const { email } = config;
  const smtp =
    transport ??
    (email.smtpEnabled
      ? nodemailer.createTransport({
          host: email.smtp.host,
          port: email.smtp.port,
          secure: email.smtp.secure,
          auth: { user: email.smtp.user, pass: email.smtp.pass },
        })
      : null);

  return {
    enabled: Boolean(smtp) || email.log,

    async send({ to, subject, text, html }) {
      if (smtp) {
        await smtp.sendMail({ from: email.from, to, subject, text, html });
        return;
      }
      if (email.log) {
        logger?.info('Email (modo desarrollo: no se envió)', { to, subject, text });
        return;
      }
      throw new HttpError(503, 'Por ahora no podemos enviar emails. Escribinos y te ayudamos.', { code: 'email_no_configurado' });
    },
  };
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const duracion = (minutos) =>
  minutos % 1440 === 0
    ? minutos === 1440
      ? '24 horas'
      : `${minutos / 1440} días`
    : minutos % 60 === 0
      ? minutos === 60
        ? '1 hora'
        : `${minutos / 60} horas`
      : `${minutos} minutos`;

/** Email con el enlace para elegir una contraseña nueva (texto y HTML con los colores de la marca). */
export function resetPasswordEmail({ nombre, url, minutos }) {
  const saludo = nombre ? `Hola, ${nombre.split(' ')[0]}:` : 'Hola:';
  const vence = duracion(minutos);
  const text = [
    saludo,
    '',
    'Recibimos un pedido para restablecer la contraseña de tu cuenta de Nexo Vial.',
    `Para elegir una contraseña nueva, abrí este enlace (vence en ${vence} y se puede usar una sola vez):`,
    '',
    url,
    '',
    'Si no lo pediste, ignorá este email: tu contraseña no cambia.',
    '',
    'Nexo Vial · Instituto de Formación Vial',
  ].join('\n');

  const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:0;background:#f4f8fc;font-family:Montserrat,Segoe UI,Arial,sans-serif;color:#24364f">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8fc;padding:32px 12px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;border:1px solid #d8e2ee">
            <tr>
              <td style="background:#012a67;border-radius:16px 16px 0 0;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:.02em">
                NEXO<span style="color:#01aaa5">VIAL</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px">
                <p style="margin:0 0 14px;font-size:16px">${escapeHtml(saludo)}</p>
                <p style="margin:0 0 14px;font-size:15px;line-height:1.6">Recibimos un pedido para restablecer la contraseña de tu cuenta de Nexo Vial. Para elegir una contraseña nueva, tocá el botón:</p>
                <p style="margin:24px 0;text-align:center">
                  <a href="${escapeHtml(url)}" style="display:inline-block;background:#045fb1;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:12px">Elegir una contraseña nueva</a>
                </p>
                <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#56677d">El enlace vence en ${escapeHtml(vence)} y se puede usar una sola vez. Si el botón no funciona, copiá esta dirección en el navegador:<br /><span style="word-break:break-all;color:#045fb1">${escapeHtml(url)}</span></p>
                <p style="margin:0;font-size:14px;line-height:1.6;color:#56677d">Si no lo pediste, ignorá este email: tu contraseña no cambia.</p>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:12px;color:#56677d">Nexo Vial · Instituto de Formación Vial</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: 'Restablecé tu contraseña de Nexo Vial', text, html };
}
