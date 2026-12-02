import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { FormField } from '../components/FormField.jsx';
import { Alert } from '../components/Alert.jsx';
import { PageLoader, Spinner } from '../components/PageLoader.jsx';
import { erroresContrasenaNueva, fieldErrors } from '../lib/errors.js';

// El token se guarda en la pestaña (sessionStorage) para que sobreviva a una recarga: en el celular,
// el navegador a veces recarga la página al volver de otra app.
const CLAVE = 'nexovial:restablecer';

function guardarToken(token) {
  try {
    if (token) window.sessionStorage.setItem(CLAVE, token);
    else window.sessionStorage.removeItem(CLAVE);
  } catch {
    // Almacenamiento bloqueado: solo se pierde lo de sobrevivir a una recarga.
  }
}

/** El token llega en el fragmento del enlace (#token=…); también se acepta ?token=…. */
function tokenDelEnlace({ hash, search }) {
  const enUrl = new URLSearchParams(hash.slice(1)).get('token') || new URLSearchParams(search).get('token');
  if (enUrl) {
    guardarToken(enUrl);
    return enUrl;
  }
  try {
    return window.sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

/** Página del enlace para elegir una contraseña nueva (pedido por email o generado desde el panel). */
export default function Restablecer() {
  const location = useLocation();
  const navigate = useNavigate();
  const { iniciarSesion } = useAuth();
  const [token] = useState(() => tokenDelEnlace(location));
  const [estado, setEstado] = useState(token ? 'verificando' : 'sin_enlace');
  const [email, setEmail] = useState('');
  const [intento, setIntento] = useState(0);
  const [fallo, setFallo] = useState(null);
  const [form, setForm] = useState({ nueva: '', repetida: '' });
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [usuario, setUsuario] = useState(null);

  // Saca el token de la barra de direcciones y del historial apenas se lee.
  useEffect(() => {
    if (location.hash || location.search) navigate(location.pathname, { replace: true });
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ¿El enlace sigue vigente? Así no se escribe la contraseña nueva en vano.
  useEffect(() => {
    if (!token) return undefined;
    const ctrl = new AbortController();
    setFallo(null);
    setEstado('verificando');
    api.verificarEnlace(token, { signal: ctrl.signal }).then(
      (r) => {
        if (r.valido) {
          setEmail(r.email ?? '');
          setEstado('listo');
        } else {
          guardarToken(null);
          setEstado('invalido');
        }
      },
      (err) => {
        if (err.name === 'AbortError') return;
        setFallo(err);
        setEstado('error');
      },
    );
    return () => ctrl.abort();
  }, [token, intento]);

  const update = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = erroresContrasenaNueva(form.nueva, form.repetida);
    setErrors(local);
    if (Object.keys(local).length) return;
    setSending(true);
    setFallo(null);
    try {
      const data = await api.restablecer({ token, password: form.nueva });
      guardarToken(null);
      iniciarSesion(data);
      setUsuario(data.user);
      setEstado('hecho');
    } catch (err) {
      if (err.code === 'enlace_invalido') {
        guardarToken(null);
        setEstado('invalido');
      } else {
        const campos = fieldErrors(err);
        if (campos.password) setErrors({ nueva: campos.password });
        else setFallo(err);
      }
    } finally {
      setSending(false);
    }
  };

  const pedirOtro = (
    <Link to="/olvide" className="btn btn--primary">
      Pedir un enlace nuevo
    </Link>
  );

  let titulo = 'Elegí una contraseña nueva';
  let subtitulo = null;
  let contenido;
  if (estado === 'verificando') {
    contenido = <PageLoader label="Revisando el enlace…" />;
  } else if (estado === 'sin_enlace') {
    titulo = 'Falta el enlace';
    contenido = (
      <div className="auth__done">
        <p>Para elegir una contraseña nueva, abrí el enlace que te mandamos por email. Si no lo tenés, pedí uno nuevo.</p>
        {pedirOtro}
      </div>
    );
  } else if (estado === 'invalido') {
    titulo = 'Este enlace ya no sirve';
    contenido = (
      <div className="auth__done">
        <Alert tone="warning">El enlace venció o ya se usó. Por seguridad, cada enlace sirve una sola vez y por un tiempo limitado.</Alert>
        {pedirOtro}
      </div>
    );
  } else if (estado === 'error') {
    contenido = (
      <div className="auth__done">
        <Alert tone="danger">{fallo?.message}</Alert>
        <button type="button" className="btn btn--outline" onClick={() => setIntento((n) => n + 1)}>
          Reintentar
        </button>
      </div>
    );
  } else if (estado === 'hecho') {
    titulo = 'Listo, ya tenés tu contraseña nueva';
    const staff = usuario?.rol === 'instructor' || usuario?.rol === 'admin';
    contenido = (
      <div className="auth__done">
        <Alert tone="success">
          Ya iniciaste sesión. Por seguridad, cerramos la sesión en los demás dispositivos donde estabas conectado.
        </Alert>
        <Link to={staff ? '/panel' : '/app'} className="btn btn--primary btn--lg btn--block">
          {staff ? 'Ir al panel' : 'Ir a mis cursos'}
        </Link>
      </div>
    );
  } else {
    subtitulo = email ? (
      <>
        Para la cuenta <strong>{email}</strong>.
      </>
    ) : null;
    contenido = (
      <>
        {fallo ? (
          <Alert tone="danger" className="auth__alert">
            {fallo.message}
          </Alert>
        ) : null}
        <form onSubmit={submit} noValidate className="form">
          {/* Para que el gestor de contraseñas guarde la nueva en la cuenta correcta. */}
          <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
          <FormField
            label="Contraseña nueva"
            name="nueva"
            type="password"
            autoComplete="new-password"
            hint="Mínimo 8 caracteres."
            value={form.nueva}
            onChange={update}
            error={errors.nueva}
            required
          />
          <FormField
            label="Repetí la contraseña nueva"
            name="repetida"
            type="password"
            autoComplete="new-password"
            value={form.repetida}
            onChange={update}
            error={errors.repetida}
            required
          />
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={sending}>
            {sending ? <Spinner /> : null}
            {sending ? 'Guardando…' : 'Guardar e ingresar'}
          </button>
        </form>
      </>
    );
  }

  return (
    <>
      <title>Elegí una contraseña nueva · Nexo Vial</title>
      <meta name="robots" content="noindex" />
      <AuthLayout title={titulo} subtitle={subtitulo}>
        {contenido}
      </AuthLayout>
    </>
  );
}
