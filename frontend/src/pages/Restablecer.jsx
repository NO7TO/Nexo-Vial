import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { FormField } from '../components/FormField.jsx';
import { Alert } from '../components/Alert.jsx';
import { PageLoader, Spinner } from '../components/PageLoader.jsx';
import { erroresContrasenaNueva, fieldErrors } from '../lib/errors.js';
import { inicioDe } from '../auth/RequireAuth.jsx';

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

/**
 * Página del enlace para elegir una contraseña nueva (pedido por email o generado desde el panel).
 * En /activar (o si la cuenta la creó un instructor y nunca se usó) es la activación de la cuenta:
 * además se confirma el nombre y se acepta la política de privacidad.
 */
export default function Restablecer({ activar = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { iniciarSesion } = useAuth();
  const [token] = useState(() => tokenDelEnlace(location));
  const [estado, setEstado] = useState(token ? 'verificando' : 'sin_enlace');
  const [email, setEmail] = useState('');
  const [enlace, setEnlace] = useState({ activacion: activar, requierePrivacidad: false, instructor: null });
  const [intento, setIntento] = useState(0);
  const [fallo, setFallo] = useState(null);
  const [form, setForm] = useState({ nombre: '', nueva: '', repetida: '', acepta: false });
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
          setEnlace({
            activacion: Boolean(r.activacion),
            requierePrivacidad: Boolean(r.requiere_privacidad),
            instructor: r.instructor ?? null,
          });
          setForm((f) => ({ ...f, nombre: f.nombre || r.nombre || '' }));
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

  const update = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = erroresContrasenaNueva(form.nueva, form.repetida);
    if (enlace.activacion && form.nombre.trim().length < 2) local.nombre = 'Ingresá tu nombre (mínimo 2 caracteres).';
    if (enlace.requierePrivacidad && !form.acepta) local.acepta = 'Para seguir tenés que aceptar la Política de privacidad.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setSending(true);
    setFallo(null);
    try {
      const data = await api.restablecer({
        token,
        password: form.nueva,
        ...(enlace.activacion ? { nombre: form.nombre.trim() } : {}),
        ...(enlace.requierePrivacidad ? { acepta_privacidad: true } : {}),
      });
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
        if (campos.password || campos.nombre || campos.acepta_privacidad) {
          setErrors({ nueva: campos.password, nombre: campos.nombre, acepta: campos.acepta_privacidad });
        } else setFallo(err);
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

  let titulo = enlace.activacion ? 'Activá tu cuenta' : 'Elegí una contraseña nueva';
  let subtitulo = null;
  let contenido;
  if (estado === 'verificando') {
    contenido = <PageLoader label="Revisando el enlace…" />;
  } else if (estado === 'sin_enlace') {
    titulo = 'Falta el enlace';
    contenido = (
      <div className="auth__done">
        <p>
          {activar
            ? 'Para activar tu cuenta, abrí el enlace de la invitación que te llegó por email. Si no lo tenés, pedí uno nuevo con tu email.'
            : 'Para elegir una contraseña nueva, abrí el enlace que te mandamos por email. Si no lo tenés, pedí uno nuevo.'}
        </p>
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
    titulo = enlace.activacion ? '¡Listo! Tu cuenta está activa' : 'Listo, ya tenés tu contraseña nueva';
    const staff = usuario?.rol === 'editor' || usuario?.rol === 'admin';
    const destino = staff ? '/panel' : inicioDe(usuario);
    contenido = (
      <div className="auth__done">
        <Alert tone="success">
          {enlace.activacion
            ? 'Ya iniciaste sesión. La próxima vez, ingresá con tu email y esta contraseña.'
            : 'Ya iniciaste sesión. Por seguridad, cerramos la sesión en los demás dispositivos donde estabas conectado.'}
        </Alert>
        <Link to={destino} className="btn btn--primary btn--lg btn--block">
          {staff ? 'Ir al panel' : destino === '/instructor' ? 'Ir a mis alumnos' : 'Ir a mis cursos'}
        </Link>
      </div>
    );
  } else {
    subtitulo = enlace.activacion ? (
      <>
        {enlace.instructor ? `${enlace.instructor} te anotó en Nexo Vial. ` : ''}Elegí tu contraseña para empezar. Tu cuenta es{' '}
        <strong>{email}</strong>.
      </>
    ) : email ? (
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
          {enlace.activacion ? (
            <FormField
              label="Nombre y apellido"
              name="nombre"
              autoComplete="name"
              value={form.nombre}
              onChange={update}
              error={errors.nombre}
              required
            />
          ) : null}
          <FormField
            label={enlace.activacion ? 'Contraseña' : 'Contraseña nueva'}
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
            label={enlace.activacion ? 'Repetí la contraseña' : 'Repetí la contraseña nueva'}
            name="repetida"
            type="password"
            autoComplete="new-password"
            value={form.repetida}
            onChange={update}
            error={errors.repetida}
            required
          />
          {enlace.requierePrivacidad ? (
            <>
              <div className={`check ${errors.acepta ? 'check--error' : ''}`}>
                <input
                  id="acepta_privacidad"
                  name="acepta"
                  type="checkbox"
                  checked={form.acepta}
                  onChange={update}
                  aria-invalid={errors.acepta ? 'true' : undefined}
                  aria-describedby={errors.acepta ? 'acepta_privacidad-error' : undefined}
                />
                <label htmlFor="acepta_privacidad">
                  Leí y acepto la{' '}
                  <Link to="/privacidad" target="_blank">
                    Política de privacidad
                  </Link>
                  .
                </label>
              </div>
              {errors.acepta ? (
                <p className="field__error" id="acepta_privacidad-error">
                  {errors.acepta}
                </p>
              ) : null}
            </>
          ) : null}
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={sending}>
            {sending ? <Spinner /> : null}
            {sending ? 'Guardando…' : enlace.activacion ? 'Activar mi cuenta' : 'Guardar e ingresar'}
          </button>
        </form>
      </>
    );
  }

  return (
    <>
      <title>{activar ? 'Activá tu cuenta · Nexo Vial' : 'Elegí una contraseña nueva · Nexo Vial'}</title>
      <meta name="robots" content="noindex" />
      <AuthLayout title={titulo} subtitle={subtitulo}>
        {contenido}
      </AuthLayout>
    </>
  );
}
