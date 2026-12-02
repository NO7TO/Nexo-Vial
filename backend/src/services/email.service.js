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

const primerNombre = (nombre) => (nombre ? nombre.trim().split(/\s+/)[0] : '');
// Los nombres los escriben las personas: en el asunto, nunca saltos de línea.
const unaLinea = (t) =>
  String(t)
    .replace(/[\r\n]+/g, ' ')
    .trim();
const FIRMA = 'Nexo Vial · Instituto de Formación Vial';

/**
 * Email con los colores de la marca: saludo, párrafos, un botón y notas al pie. Devuelve el texto
 * plano y el HTML (todos los datos se escapan).
 */
function emailConBoton({ nombre, parrafos, boton, notas = [] }) {
  const saludo = nombre ? `Hola, ${primerNombre(nombre)}:` : 'Hola:';
  const text = [
    saludo,
    '',
    ...parrafos.flatMap((p) => [p, '']),
    `${boton.texto}: ${boton.url}`,
    '',
    ...notas.flatMap((n) => [n, '']),
    FIRMA,
  ].join('\n');
  const parrafo = (t, color = '#24364f', size = 15) =>
    `<p style="margin:0 0 14px;font-size:${size}px;line-height:1.6;color:${color}">${escapeHtml(t)}</p>`;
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
                ${parrafos.map((t) => parrafo(t)).join('\n                ')}
                <p style="margin:24px 0;text-align:center">
                  <a href="${escapeHtml(boton.url)}" style="display:inline-block;background:#045fb1;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:12px">${escapeHtml(boton.texto)}</a>
                </p>
                <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#56677d">Si el botón no funciona, copiá esta dirección en el navegador:<br /><span style="word-break:break-all;color:#045fb1">${escapeHtml(boton.url)}</span></p>
                ${notas.map((t) => parrafo(t, '#56677d', 14)).join('\n                ')}
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:12px;color:#56677d">${FIRMA}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  return { text, html };
}

/** Email con el enlace para elegir una contraseña nueva. */
export function resetPasswordEmail({ nombre, url, minutos }) {
  const vence = duracion(minutos);
  return {
    subject: 'Restablecé tu contraseña de Nexo Vial',
    ...emailConBoton({
      nombre,
      parrafos: [
        'Recibimos un pedido para restablecer la contraseña de tu cuenta de Nexo Vial.',
        `Para elegir una contraseña nueva, abrí este enlace (vence en ${vence} y se puede usar una sola vez).`,
      ],
      boton: { texto: 'Elegir una contraseña nueva', url },
      notas: ['Si no lo pediste, ignorá este email: tu contraseña no cambia.'],
    }),
  };
}

/** Cuenta creada por un instructor que todavía no se activó y pide un enlace («¿Olvidaste…?»). */
export function activarCuentaEmail({ nombre, url, minutos }) {
  return {
    subject: 'Activá tu cuenta de Nexo Vial',
    ...emailConBoton({
      nombre,
      parrafos: [
        'Para empezar a usar tu cuenta de Nexo Vial, elegí tu contraseña.',
        `El enlace vence en ${duracion(minutos)} y se puede usar una sola vez.`,
      ],
      boton: { texto: 'Activar mi cuenta', url },
      notas: ['Si no lo pediste, ignorá este email.'],
    }),
  };
}

/** Invitación: un instructor anotó a una persona que todavía no tenía cuenta. */
export function invitacionEmail({ nombre, instructor, cursos, url, minutos }) {
  const lista = cursos.map((c) => `«${c}»`).join(' y ');
  return {
    subject: unaLinea(`${instructor} te anotó en Nexo Vial`),
    ...emailConBoton({
      nombre,
      parrafos: [
        `${instructor} te anotó en ${cursos.length > 1 ? 'los cursos' : 'el curso'} ${lista} de Nexo Vial: lo hacés online, a tu ritmo, desde la computadora o el celular.`,
        `Para empezar, activá tu cuenta eligiendo una contraseña. El enlace vence en ${duracion(minutos)} y se puede usar una sola vez.`,
      ],
      boton: { texto: 'Activar mi cuenta', url },
      notas: [
        `${instructor} va a poder ver tu avance en ${cursos.length > 1 ? 'esos cursos' : 'ese curso'}.`,
        `Si no conocés a ${instructor} o no esperabas este email, ignoralo.`,
      ],
    }),
  };
}

/** Aviso a alguien que ya tenía cuenta: un instructor le dio acceso a un curso. */
export function cursoAsignadoEmail({ nombre, instructor, curso, dias, url }) {
  return {
    subject: unaLinea(`Tenés acceso a «${curso}»`),
    ...emailConBoton({
      nombre,
      parrafos: [
        `${instructor} te dio acceso al curso «${curso}» de Nexo Vial por ${dias === 1 ? '1 día' : `${dias} días`}.`,
        'Entrá con tu cuenta de siempre (el mismo email) y el curso aparece en Mis cursos.',
      ],
      boton: { texto: 'Ir al curso', url },
      notas: [`${instructor} va a poder ver tu avance en ese curso.`],
    }),
  };
}
