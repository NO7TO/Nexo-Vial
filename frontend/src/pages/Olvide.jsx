import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../api/client.js';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { FormField } from '../components/FormField.jsx';
import { Alert } from '../components/Alert.jsx';
import { Spinner } from '../components/PageLoader.jsx';
import { SITE, helpHref } from '../config/site.js';
import { fieldErrors } from '../lib/errors.js';
import { formatMinutos } from '../lib/format.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** «¿Olvidaste tu contraseña?»: pide un enlace por email para elegir una nueva. */
export default function Olvide() {
  const location = useLocation();
  // Desde el login llega el email que la persona ya había escrito (en el estado del historial, no en la URL).
  const [email, setEmail] = useState(() => (typeof location.state?.email === 'string' ? location.state.email : ''));
  const [error, setError] = useState(null);
  const [fallo, setFallo] = useState(null);
  const [enviado, setEnviado] = useState(null);
  const [sending, setSending] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    const limpio = email.trim();
    if (!EMAIL_RE.test(limpio)) {
      setError(limpio ? 'Ingresá un email válido.' : 'Ingresá tu email.');
      return;
    }
    setError(null);
    setFallo(null);
    setSending(true);
    try {
      const { minutos } = await api.olvide(limpio);
      setEnviado({ email: limpio, minutos });
    } catch (err) {
      const campo = fieldErrors(err).email;
      if (campo) setError(campo);
      else setFallo(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <title>Restablecer la contraseña · Nexo Vial</title>
      <meta name="robots" content="noindex" />
      <AuthLayout
        title={enviado ? 'Revisá tu email' : '¿Olvidaste tu contraseña?'}
        subtitle={enviado ? null : 'Escribí el email de tu cuenta y te mandamos un enlace para elegir una contraseña nueva.'}
        footer={
          <p>
            ¿Te acordaste? <Link to="/ingresar">Ingresá</Link>
          </p>
        }
      >
        {enviado ? (
          <div className="auth__done">
            <Alert tone="success">
              Si hay una cuenta de Nexo Vial con <strong>{enviado.email}</strong>, en unos minutos te llega un email con el enlace. Vence en{' '}
              {formatMinutos(enviado.minutos)} y se puede usar una sola vez.
            </Alert>
            <p className="muted">
              ¿No te llega? Revisá la carpeta de spam o correo no deseado. Si sigue sin aparecer, escribinos a{' '}
              <a href={helpHref}>{SITE.contacto.email}</a> y te ayudamos.
            </p>
            <button type="button" className="btn btn--outline" onClick={() => setEnviado(null)}>
              Probar con otro email
            </button>
          </div>
        ) : (
          <>
            {fallo?.code === 'email_no_configurado' ? (
              <Alert tone="warning" title="No podemos enviar el email en este momento" className="auth__alert">
                Escribinos a <a href={helpHref}>{SITE.contacto.email}</a> desde el email de tu cuenta y te mandamos el enlace para elegir
                una contraseña nueva.
              </Alert>
            ) : fallo ? (
              <Alert tone="danger" className="auth__alert">
                {fallo.message}
              </Alert>
            ) : null}
            <form onSubmit={enviar} noValidate className="form">
              <FormField
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={error}
                required
              />
              <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={sending}>
                {sending ? <Spinner /> : null}
                {sending ? 'Enviando…' : 'Enviarme el enlace'}
              </button>
            </form>
          </>
        )}
      </AuthLayout>
    </>
  );
}
