import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';
import { FormField } from '../components/FormField.jsx';
import { Alert } from '../components/Alert.jsx';
import { Spinner } from '../components/PageLoader.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { inicioDe, safeNext } from '../auth/RequireAuth.jsx';
import { GOOGLE_ERRORS, fieldErrors } from '../lib/errors.js';

export default function Login() {
  const { user, status, login, refresh } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const conNext = params.has('next') ? `?next=${encodeURIComponent(next)}` : '';

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(GOOGLE_ERRORS[params.get('error')] ?? null);
  const [sending, setSending] = useState(false);

  // Si ya hay una sesión abierta (por ejemplo, en otra pestaña), va directo al curso.
  useEffect(() => {
    if (status === 'ready' && !user) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (user) return <Navigate to={params.has('next') ? next : inicioDe(user)} replace />;

  const update = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!form.email.trim()) local.email = 'Ingresá tu email.';
    if (!form.password) local.password = 'Ingresá tu contraseña.';
    setErrors(local);
    if (Object.keys(local).length) return;

    setSending(true);
    setMessage(null);
    try {
      const data = await login(form);
      navigate(params.has('next') ? next : inicioDe(data.user), { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <title>Ingresar · Nexo Vial</title>
      <AuthLayout
        title="Ingresá a tu cuenta"
        subtitle="Accedé a tus cursos y retomá desde donde quedaste."
        footer={
          <p>
            ¿Todavía no tenés cuenta? <Link to={`/registro${conNext}`}>Creá una ahora</Link>
          </p>
        }
      >
        {message ? (
          <Alert tone="danger" className="auth__alert">
            {message}
          </Alert>
        ) : null}

        <GoogleButton label="Continuar con Google" />

        <p className="divider">
          <span>o con tu email</span>
        </p>

        <form onSubmit={submit} noValidate className="form">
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
            autoComplete="current-password"
            value={form.password}
            onChange={update}
            error={errors.password}
            required
          />
          <p className="auth__forgot">
            {/* El email ya escrito pasa en el estado del historial (no en la URL). */}
            <Link to="/olvide" state={form.email.trim() ? { email: form.email.trim() } : undefined}>
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={sending}>
            {sending ? <Spinner /> : null}
            {sending ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
      </AuthLayout>
    </>
  );
}
