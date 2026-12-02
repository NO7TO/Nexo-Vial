import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader, Spinner } from '../../components/PageLoader.jsx';
import { helpHref } from '../../config/site.js';
import { formatMoney } from '../../lib/format.js';
import { irA } from '../../lib/navegar.js';
import { ErrorCarga, cursosParaAnotar, plural, precioPorAlumno } from './shared.jsx';
import '../../styles/app.css';
import '../../styles/instructor.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_EN_TEXTO = /[^\s,;<>()"']+@[^\s,;<>()"']+\.[^\s,;<>()"']+/;
export const MAX_POR_VEZ = 50;

let semilla = 0;
const nuevaFila = (datos = {}) => ({ key: ++semilla, nombre: datos.nombre ?? '', email: datos.email ?? '' });
const vacia = (f) => !f.nombre.trim() && !f.email.trim();
const limpio = (email) => email.trim().toLowerCase();

/** Lista pegada (por ejemplo, de una planilla): un alumno por línea, con su nombre y su email. */
export function leerLista(texto) {
  const filas = [];
  const sinEmail = [];
  for (const linea of texto.split(/\r?\n/)) {
    const l = linea.trim();
    if (!l) continue;
    const m = l.match(EMAIL_EN_TEXTO);
    if (!m) {
      sinEmail.push(l);
      continue;
    }
    const nombre = l
      .replace(m[0], ' ')
      .replace(/[<>()"';,\t|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–:]+|[\s\-–:]+$/g, '')
      .trim();
    filas.push({ nombre, email: m[0].toLowerCase() });
  }
  return { filas, sinEmail };
}

/** Mismas reglas que la API: nombre (2+ letras), email válido y sin repetidos. Las filas vacías no cuentan. */
function validar(filas) {
  const errores = {};
  const vistos = new Set();
  for (const f of filas) {
    if (vacia(f)) continue;
    const e = {};
    if (f.nombre.trim().length < 2) e.nombre = 'Ingresá el nombre.';
    if (!EMAIL_RE.test(limpio(f.email))) e.email = 'Ingresá un email válido.';
    else if (vistos.has(limpio(f.email))) e.email = 'Este email ya está en la lista.';
    else vistos.add(limpio(f.email));
    if (Object.keys(e).length) errores[f.key] = e;
  }
  return errores;
}

/** /instructor/anotar: anota alumnos en un curso usando los cupos disponibles y paga los que falten. */
export default function Anotar() {
  const [params] = useSearchParams();
  const location = useLocation();
  const state = useApi((signal) => api.instructor.resumen({ signal }), []);
  const [slug, setSlug] = useState(params.get('curso') ?? '');
  // Desde la ficha de un alumno («Renovar acceso») llega ya cargado (en el estado del historial, no en la URL).
  const [filas, setFilas] = useState(() => {
    const previas = location.state?.alumnos;
    return Array.isArray(previas) && previas.length ? previas.map(nuevaFila) : [nuevaFila()];
  });
  const [errores, setErrores] = useState({});
  const [lista, setLista] = useState(null);
  const [avisoLista, setAvisoLista] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState(null);
  const [resultado, setResultado] = useState(null);

  if (state.status === 'loading') return <PageLoader label="Cargando tus cursos…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    return (
      <div className="app-page">
        <div className="container narrow">
          <ErrorCarga state={state} title="No pudimos cargar tus cursos" />
        </div>
      </div>
    );
  }

  const { alumnos, email_habilitado: emailHabilitado, pagos_habilitados: pagosHabilitados } = state.data;
  const cursos = cursosParaAnotar(state.data.cursos);
  const curso = cursos.find((c) => c.slug === slug) ?? (cursos.length === 1 ? cursos[0] : null);

  const validas = filas.filter((f) => !vacia(f));
  const n = validas.length;
  const usaCupos = curso && !curso.gratis ? Math.min(n, curso.cupos_disponibles) : 0;
  const aPagar = curso && !curso.gratis ? n - usaCupos : 0;
  const total = aPagar * (curso?.precio ?? 0);
  const porEmail = new Map(alumnos.map((a) => [a.email, a]));
  const anotadoEn = (f) => (curso ? porEmail.get(limpio(f.email))?.cursos.find((c) => c.id === curso.id) : null);

  const cambiar = (key, campo, valor) => {
    setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)));
    if (errores[key]?.[campo]) setErrores((e) => ({ ...e, [key]: { ...e[key], [campo]: undefined } }));
  };
  const quitar = (key) => setFilas((fs) => (fs.length > 1 ? fs.filter((f) => f.key !== key) : [nuevaFila()]));

  const agregarLista = () => {
    const { filas: nuevas, sinEmail } = leerLista(lista ?? '');
    if (nuevas.length) setFilas((fs) => [...fs.filter((f) => !vacia(f)), ...nuevas.map(nuevaFila)]);
    setAvisoLista(
      nuevas.length || sinEmail.length
        ? {
            tone: sinEmail.length ? 'warning' : 'success',
            texto: `${nuevas.length ? `Agregamos ${plural(nuevas.length, 'alumno', 'alumnos')}.` : ''}${
              sinEmail.length ? ` No encontramos un email en: ${sinEmail.map((l) => `«${l}»`).join(', ')}.` : ''
            }`.trim(),
          }
        : { tone: 'warning', texto: 'La lista está vacía.' },
    );
    if (nuevas.length) setLista(null);
  };

  const enviar = async (e) => {
    e.preventDefault();
    setFallo(null);
    setResultado(null);
    const errs = validar(filas);
    setErrores(errs);
    if (!curso) return setFallo({ message: 'Elegí el curso.' });
    if (Object.keys(errs).length) return setFallo({ message: 'Revisá los datos marcados.' });
    if (!n) return setFallo({ message: 'Agregá al menos un alumno.' });
    if (n > MAX_POR_VEZ) return setFallo({ message: `Podés anotar hasta ${MAX_POR_VEZ} alumnos por vez.` });

    setEnviando(true);
    let redirige = false;
    try {
      const r = await api.instructor.inscribir({
        curso: curso.slug,
        alumnos: validas.map((f) => ({ nombre: f.nombre.trim(), email: limpio(f.email) })),
      });
      if (r.pago?.url) {
        redirige = true;
        irA(r.pago.url);
        return undefined;
      }
      setResultado({ ...r, curso: curso.titulo });
      // Los que quedaron sin anotar (falta el pago) siguen en el formulario para volver a intentarlo.
      setFilas(r.pendientes.length ? r.pendientes.map(nuevaFila) : [nuevaFila()]);
      state.reload();
    } catch (err) {
      setFallo(err);
    } finally {
      if (!redirige) setEnviando(false);
    }
    return undefined;
  };

  return (
    <>
      <title>Anotar alumnos · Nexo Vial</title>
      <div className="app-page">
        <div className="container narrow">
          <nav className="module-crumbs" aria-label="Ubicación">
            <Link to="/instructor">
              <Icon name="arrowLeft" size={18} /> Mis alumnos
            </Link>
          </nav>
          <header className="page-head">
            <p className="kicker">Instructor</p>
            <h1>Anotar alumnos</h1>
            <p className="muted">
              Cargá el nombre y el email de cada alumno. Les llega una invitación para activar su cuenta; si ya tenían cuenta, el curso
              aparece en la suya.
            </p>
          </header>

          {resultado?.inscriptos.length ? (
            <Alert
              tone="success"
              title={`Anotaste a ${plural(resultado.inscriptos.length, 'alumno', 'alumnos')} en «${resultado.curso}»`}
              className="mb"
              action={
                <Link className="btn btn--sm btn--primary" to="/instructor">
                  Ver mis alumnos
                </Link>
              }
            >
              <ul className="lista-simple">
                {resultado.inscriptos.map((a) => (
                  <li key={a.id}>
                    {a.nombre} ({a.email}){a.pendiente_activacion ? ' · cuenta nueva' : ' · ya tenía cuenta'}
                  </li>
                ))}
              </ul>
              <p>
                {emailHabilitado
                  ? 'Les mandamos un email: los nuevos activan su cuenta con el enlace y los que ya tenían cuenta ven el curso al ingresar.'
                  : 'Por ahora el sitio no manda emails: en Mis alumnos, entrá a cada alumno nuevo y copiá su enlace de invitación para mandárselo.'}
              </p>
            </Alert>
          ) : null}
          {resultado?.pendientes.length ? (
            <Alert tone="warning" title={`Falta pagar ${plural(resultado.pendientes.length, 'acceso', 'accesos')}`} className="mb">
              {resultado.error_pago?.code === 'pagos_no_disponibles' ? (
                <>
                  Los pagos online todavía no están habilitados: <a href={helpHref}>escribinos</a> para comprar cupos por transferencia.
                </>
              ) : (
                <>{resultado.error_pago?.message ?? 'No pudimos iniciar el pago.'} Quedaron en el formulario para volver a intentarlo.</>
              )}
            </Alert>
          ) : null}

          {cursos.length === 0 ? (
            <Alert tone="info">Todavía no hay cursos disponibles para anotar alumnos.</Alert>
          ) : (
            <form className="panel anotar" onSubmit={enviar} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="anotar-curso">
                  Curso
                </label>
                <select
                  id="anotar-curso"
                  className="field__input"
                  value={curso?.slug ?? ''}
                  onChange={(e) => setSlug(e.target.value)}
                  aria-describedby="anotar-curso-info"
                >
                  {!curso ? <option value="">Elegí un curso</option> : null}
                  {cursos.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.titulo}
                    </option>
                  ))}
                </select>
                {curso ? (
                  <p className="field__hint" id="anotar-curso-info">
                    {precioPorAlumno(curso)}
                    {curso.gratis ? '' : ` · tenés ${plural(curso.cupos_disponibles, 'cupo disponible', 'cupos disponibles')}`}
                  </p>
                ) : null}
              </div>

              <ul className="anotar-filas">
                {filas.map((f, i) => {
                  const previo = anotadoEn(f);
                  return (
                    <li key={f.key}>
                      <fieldset className="anotar-fila">
                        <legend className="sr-only">Alumno {i + 1}</legend>
                        <FormField
                          label="Nombre y apellido"
                          name={`nombre-${f.key}`}
                          autoComplete="off"
                          value={f.nombre}
                          onChange={(e) => cambiar(f.key, 'nombre', e.target.value)}
                          error={errores[f.key]?.nombre}
                        />
                        <FormField
                          label="Email"
                          name={`email-${f.key}`}
                          type="email"
                          inputMode="email"
                          autoComplete="off"
                          value={f.email}
                          onChange={(e) => cambiar(f.key, 'email', e.target.value)}
                          error={errores[f.key]?.email}
                        />
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm anotar-fila__quitar"
                          onClick={() => quitar(f.key)}
                          aria-label={`Quitar al alumno ${i + 1}`}
                        >
                          <Icon name="trash" />
                        </button>
                        {previo && curso && !curso.gratis ? (
                          <p className="anotar-fila__nota">
                            Ya está anotado en este curso: se le suman {curso.dias_acceso} días de acceso.
                          </p>
                        ) : null}
                      </fieldset>
                    </li>
                  );
                })}
              </ul>

              <div className="anotar-acciones">
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => setFilas((fs) => [...fs, nuevaFila()])}
                  disabled={filas.length >= MAX_POR_VEZ}
                >
                  <Icon name="plus" /> Agregar otro alumno
                </button>
                {lista === null ? (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLista('')}>
                    <Icon name="clipboard" /> Pegar una lista
                  </button>
                ) : null}
              </div>

              {lista !== null ? (
                <div className="field anotar-lista">
                  <label className="field__label" htmlFor="anotar-lista">
                    Pegá la lista: un alumno por línea, con su nombre y su email
                  </label>
                  <textarea
                    id="anotar-lista"
                    className="field__input"
                    value={lista}
                    onChange={(e) => setLista(e.target.value)}
                    placeholder={'Ana Pérez, ana@ejemplo.com\nJuan Gómez juan@ejemplo.com'}
                  />
                  <div className="anotar-acciones mt">
                    <button type="button" className="btn btn--outline btn--sm" onClick={agregarLista}>
                      Agregar a la lista
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLista(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : null}
              {avisoLista ? <Alert tone={avisoLista.tone}>{avisoLista.texto}</Alert> : null}

              {curso && n ? (
                <div className="anotar-resumen" aria-live="polite">
                  {curso.gratis ? (
                    <p>Curso gratis: anotás a {plural(n, 'alumno', 'alumnos')} sin costo.</p>
                  ) : (
                    <>
                      <p>
                        Anotás a {plural(n, 'alumno', 'alumnos')}
                        {usaCupos ? ` y usás ${plural(usaCupos, 'cupo disponible', 'cupos disponibles')}` : ''}.
                      </p>
                      {aPagar ? (
                        <p className="anotar-resumen__total">
                          A pagar: {plural(aPagar, 'acceso', 'accesos')} × {formatMoney(curso.precio, curso.moneda)} ={' '}
                          {formatMoney(total, curso.moneda)}
                        </p>
                      ) : null}
                      {aPagar ? (
                        <p className="muted">
                          Pagás con Mercado Pago y, cuando se aprueba el pago,{' '}
                          {aPagar === 1 ? 'ese alumno queda anotado' : 'esos alumnos quedan anotados'}.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}

              {aPagar && !pagosHabilitados ? (
                <Alert tone="warning">
                  Te faltan {plural(aPagar, 'cupo', 'cupos')} y los pagos online todavía no están habilitados.{' '}
                  {usaCupos ? 'Podés anotar a los que entran en tus cupos y ' : 'Podés '}
                  <a href={helpHref}>escribirnos</a> para comprar más por transferencia.
                </Alert>
              ) : null}
              {fallo ? <Alert tone="danger">{fallo.message}</Alert> : null}

              <button type="submit" className="btn btn--primary btn--lg" disabled={enviando}>
                {enviando ? <Spinner /> : null}
                {enviando
                  ? aPagar
                    ? 'Yendo a Mercado Pago…'
                    : 'Anotando…'
                  : aPagar && pagosHabilitados
                    ? `Anotar y pagar ${formatMoney(total, curso.moneda)}`
                    : `Anotar ${n > 1 ? plural(n, 'alumno', 'alumnos') : 'alumno'}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
