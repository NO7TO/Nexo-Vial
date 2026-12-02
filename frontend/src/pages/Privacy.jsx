import { Link } from 'react-router';
import { SITE } from '../config/site.js';
import '../styles/app.css';

// ⚠ Plantilla orientativa. Completá los datos de src/config/site.js y hacela revisar por un
// profesional antes de publicar (RGPD de la UE y Ley N.º 18.331 de Uruguay, según corresponda).
export default function Privacy() {
  const { legal, contacto } = SITE;
  return (
    <>
      <title>Política de privacidad · Nexo Vial</title>
      <div className="app-page">
        <article className="container narrow prose">
          <p className="kicker">Legal</p>
          <h1>Política de privacidad y cookies</h1>
          <p className="prose__updated">Última actualización: {legal.actualizada}</p>

          <p>
            En {SITE.nombreCorto} ({SITE.nombreCompleto}) cuidamos tus datos personales. Esta política explica qué datos tratamos cuando
            usás este sitio y el curso online, para qué, durante cuánto tiempo y cómo podés ejercer tus derechos, conforme al Reglamento
            General de Protección de Datos (RGPD, UE 2016/679) y a la Ley N.º 18.331 de Protección de Datos Personales de Uruguay.
          </p>

          <h2>1. Responsable del tratamiento</h2>
          <ul>
            <li>Razón social: {legal.razonSocial}</li>
            <li>Identificación fiscal: {legal.identificacionFiscal}</li>
            <li>Domicilio: {legal.domicilio}</li>
            <li>
              Contacto para privacidad: <a href={`mailto:${legal.emailPrivacidad}`}>{legal.emailPrivacidad}</a>
            </li>
          </ul>

          <h2>2. Qué datos tratamos</h2>
          <ul>
            <li>
              <strong>Datos de tu cuenta:</strong> nombre, email y, si te registrás con email, tu contraseña (guardada solo como hash
              cifrado con bcrypt; nadie puede leerla).
            </li>
            <li>
              <strong>Si ingresás con Google:</strong> el identificador de tu cuenta de Google, tu nombre y tu email. No accedemos a tus
              contactos, archivos ni a otros datos de Google.
            </li>
            <li>
              <strong>Si te anotó tu instructor o tu escuela:</strong> tu nombre y tu email los cargó esa persona para crearte la cuenta (o
              sumarte el curso) y mandarte la invitación. Guardamos quién te anotó y en qué cursos.
            </li>
            <li>
              <strong>Datos del servicio:</strong> tipo de cuenta (alumno, instructor, editor o administrador), fecha de alta, fecha de
              vencimiento del acceso, último ingreso y estado de la cuenta. Si sos instructor, también los accesos (cupos) que compraste y
              los alumnos que anotaste.
            </li>
            <li>
              <strong>Datos del curso:</strong> tu avance en cada módulo (hasta dónde viste cada video), las respuestas e intentos de las
              evaluaciones y los módulos aprobados.
            </li>
            <li>
              <strong>Datos de pago:</strong> importe, moneda, fecha, estado y número de operación de Mercado Pago, y el medio de pago usado
              (por ejemplo, «tarjeta de crédito»). Los datos de tu tarjeta o cuenta los procesa Mercado Pago: nosotros no los recibimos ni
              los guardamos.
            </li>
            <li>
              <strong>Datos técnicos:</strong> la dirección IP se usa de forma transitoria para limitar intentos abusivos (rate limiting) y
              no se guarda asociada a tu cuenta.
            </li>
          </ul>

          <h2>3. Para qué y con qué base legal</h2>
          <ul>
            <li>
              <strong>Prestar el servicio</strong> (crear tu cuenta, darte acceso al curso durante el plazo que compraste, registrar tu
              avance, corregir las evaluaciones y habilitarte los módulos siguientes): ejecución del contrato o de las condiciones del
              servicio que aceptás al registrarte (art. 6.1.b RGPD).
            </li>
            <li>
              <strong>Cobrar el curso</strong> y cumplir obligaciones contables y fiscales: ejecución del contrato y obligación legal (art.
              6.1.b y 6.1.c RGPD).
            </li>
            <li>
              <strong>Acompañarte en el curso:</strong> el equipo de {SITE.nombreCorto} (editores y administradores) puede ver tu nombre, tu
              email, tu avance y los resultados de tus evaluaciones. Si te anotó un instructor o una escuela, esa persona ve tu nombre, tu
              email, tu último ingreso y tu avance en los cursos en los que te anotó, no en los demás (ejecución del contrato).
            </li>
            <li>
              <strong>Recuperar o activar tu cuenta:</strong> si pedís restablecer tu contraseña (o le pedís ayuda a un administrador), o si
              te anotó un instructor, te mandamos a tu email un enlace que vence y sirve una sola vez; si ya tenías cuenta, un aviso del
              curso nuevo (ejecución del contrato). No te mandamos emails publicitarios.
            </li>
            <li>
              <strong>Seguridad</strong> (prevenir accesos indebidos y abusos): interés legítimo (art. 6.1.f RGPD).
            </li>
            <li>
              <strong>Responder tus consultas</strong> cuando nos escribís: tu consentimiento y nuestro interés legítimo en atenderte.
            </li>
          </ul>
          <p>No usamos tus datos para publicidad, no los vendemos y no tomamos decisiones automatizadas que te afecten.</p>

          <h2>4. Cuánto tiempo los conservamos</h2>
          <p>
            Mientras tu cuenta exista. Si tu acceso vence, conservamos la cuenta y tu avance para que puedas renovar y seguir donde
            quedaste; podés eliminarla cuando quieras desde <Link to="/app/cuenta">Mi cuenta</Link>. Las cuentas vencidas pueden eliminarse
            de forma automática tras el plazo de conservación que defina {SITE.nombreCorto}. Los registros de pago se conservan, sin tus
            datos personales, durante el plazo que exija la normativa contable y fiscal.
          </p>

          <h2>5. Con quién los compartimos</h2>
          <p>
            Solo con proveedores que nos ayudan a operar la plataforma y que actúan como encargados del tratamiento bajo contrato:
            alojamiento del sitio y de la API, base de datos (MongoDB Atlas), almacenamiento y reproducción de los videos (Bunny Stream, que
            recibe datos técnicos de tu conexión, como la IP, para entregarte el video), el servicio de correo con el que te enviamos los
            emails de la plataforma (como el enlace para restablecer tu contraseña) y Google (solo si elegís ingresar con Google). Los pagos
            los procesa Mercado Pago, que trata tus datos de pago según su propia política de privacidad. Algunos de estos proveedores
            pueden estar fuera de tu país; en ese caso exigimos garantías adecuadas (por ejemplo, cláusulas contractuales tipo de la
            Comisión Europea).
          </p>

          <h2>6. Tus derechos</h2>
          <p>Podés ejercer en cualquier momento tus derechos de acceso, rectificación, supresión, portabilidad, limitación y oposición:</p>
          <ul>
            <li>
              Desde <Link to="/app/cuenta">Mi cuenta</Link>: descargar tus datos (acceso y portabilidad), corregir tu nombre (rectificación)
              o eliminar tu cuenta (supresión).
            </li>
            <li>
              Escribiendo a <a href={`mailto:${legal.emailPrivacidad}`}>{legal.emailPrivacidad}</a>.
            </li>
          </ul>
          <p>
            Si considerás que no atendimos tu solicitud, podés reclamar ante la autoridad de control: en Uruguay, la Unidad Reguladora y de
            Control de Datos Personales (URCDP); en la Unión Europea, la autoridad de protección de datos de tu país (en España, la AEPD).
          </p>

          <h2>7. Cookies</h2>
          <p>
            Este sitio usa únicamente cookies técnicas, necesarias para que el servicio funcione. No usamos cookies de análisis ni de
            publicidad, por eso no te pedimos consentimiento.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Cookie</th>
                <th scope="col">Para qué sirve</th>
                <th scope="col">Duración</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>nexovial_sesion</code>
                </td>
                <td>Mantener tu sesión iniciada (httpOnly, no accesible desde JavaScript).</td>
                <td>7 días o hasta que cierres sesión</td>
              </tr>
              <tr>
                <td>
                  <code>nexovial_oauth</code>
                </td>
                <td>Proteger el ingreso con Google contra ataques CSRF.</td>
                <td>10 minutos</td>
              </tr>
            </tbody>
          </table>
          <p>
            Además, el navegador guarda una marca local (<code>nexovial:sesion</code>) para recordar si tenés una sesión abierta y, si
            elegís el modo claro u oscuro con el interruptor, esa preferencia (<code>nexovial_tema</code>). Mientras elegís una contraseña
            nueva con un enlace, la pestaña guarda el código de ese enlace (<code>nexovial:restablecer</code>) y lo borra al terminar. No
            contienen datos personales. El reproductor de videos y la página de pago de Mercado Pago pueden usar sus propias cookies
            técnicas mientras los usás.
          </p>

          <h2>8. Seguridad</h2>
          <p>
            Usamos conexiones cifradas (HTTPS), contraseñas con hash, sesiones firmadas, enlaces de video temporales, enlaces de un solo uso
            y con vencimiento para restablecer la contraseña, verificación de las notificaciones de pago y límites de intentos para proteger
            tu información. Al cambiar tu contraseña se cierran las sesiones abiertas en tus otros dispositivos.
          </p>

          <h2>9. Menores de edad</h2>
          <p>La plataforma está dirigida a personas mayores de 18 años en el marco de actividades laborales o de formación.</p>

          <h2>10. Cambios</h2>
          <p>
            Si cambiamos esta política te lo vamos a informar en el sitio. Para consultas generales, escribinos a{' '}
            <a href={`mailto:${contacto.email}`}>{contacto.email}</a>.
          </p>
        </article>
      </div>
    </>
  );
}
