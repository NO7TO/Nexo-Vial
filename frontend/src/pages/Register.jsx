import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';
import { FormField } from '../components/FormField.jsx';
import { Alert } from '../components/Alert.jsx';
import { Spinner } from '../components/PageLoader.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { fieldErrors } from '../lib/errors.js';
import { SITE } from '../config/site.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar(form) {
  const e = {};
  if (form.nombre.trim().length < 2) e.nombre = 'Ingresá tu nombre (mínimo 2 caracteres).';
  if (!EMAIL_RE.test(form.email.trim())) e.email = 'Ingresá un email válido.';
  if (form.password.length < 8) e.password = 'La contraseña debe tener al menos 8 caracteres.';
  if (!form.acepta_privacidad) e.acepta_privacidad = 'Para crear la cuenta tenés que aceptar la Política de privacidad.';
  return e;
}

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ nombre: '', email: '', password: '', acepta_privacidad: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [sending, setSending] = useState(false);
  // Evita que la redirección "ya tenés sesión" pise la navegación a la bienvenida tras registrarse.
  const justRegistered = useRef(false);

  if (user && !justRegistered.current) return <Navigate to="/app" replace />;

  const update = (e) => {
    const { name, type, checked, value } = e.target;
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const local = validar(form);
    setErrors(local);
    if (Object.keys(local).length) return;

    setSending(true);
    setMessage(null);
    try {
      justRegistered.current = true;
      await register(form);
      navigate('/app?bienvenida=1', { replace: true });
    } catch (err) {
      justRegistered.current = false;
      setErrors(fieldErrors(err));
      setMessage(err.message);
      setSending(false);
    }
  };

  return (
    <>
      <title>Crear cuenta · SACSEVI</title>
      <AuthLayout
        title="Creá tu cuenta"
        subtitle={`Desde hoy tenés ${SITE.diasDeAcceso} días de acceso a la serie de videos.`}
        footer={
          <p>
            ¿Ya tenés cuenta? <Link to="/ingresar">Ingresá</Link>
          </p>
        }
      >
        {message ? (
          <Alert tone="danger" className="auth__alert">
            {message} {errors.email && message.includes('Ya existe') ? <Link to="/ingresar">Ir a ingresar</Link> : null}
          </Alert>
        ) : null}

        <GoogleButton label="Registrarse con Google" />
        <p className="auth__legal">
          Al continuar con Google aceptás la <Link to="/privacidad">Política de privacidad</Link>.
        </p>

        <p className="divider">
          <span>o con tu email</span>
        </p>

        <form onSubmit={submit} noValidate className="form">
          <FormField
            label="Nombre y apellido"
            name="nombre"
            autoComplete="name"
            value={form.nombre}
            onChange={update}
            error={errors.nombre}
            required
          />
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={form.email}
            onChange={update}
            error={errors.email}
            required
          />
          <FormField
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="Mínimo 8 caracteres."
            value={form.password}
            onChange={update}
            error={errors.password}
            required
          />

          <div className={`check ${errors.acepta_privacidad ? 'check--error' : ''}`}>
            <input
              id="acepta_privacidad"
              name="acepta_privacidad"
              type="checkbox"
              checked={form.acepta_privacidad}
              onChange={update}
              aria-invalid={errors.acepta_privacidad ? 'true' : undefined}
              aria-describedby={errors.acepta_privacidad ? 'acepta_privacidad-error' : undefined}
            />
            <label htmlFor="acepta_privacidad">
              Leí y acepto la{' '}
              <Link to="/privacidad" target="_blank">
                Política de privacidad
              </Link>
              .
            </label>
          </div>
          {errors.acepta_privacidad ? (
            <p className="field__error" id="acepta_privacidad-error">
              {errors.acepta_privacidad}
            </p>
          ) : null}

          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={sending}>
            {sending ? <Spinner /> : null}
            {sending ? 'Creando tu cuenta…' : 'Crear cuenta y empezar'}
          </button>
        </form>
      </AuthLayout>
    </>
  );
}
