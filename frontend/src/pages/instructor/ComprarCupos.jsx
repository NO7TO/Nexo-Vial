import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader, Spinner } from '../../components/PageLoader.jsx';
import { helpHref } from '../../config/site.js';
import { formatMoney, pluralDias } from '../../lib/format.js';
import { irA } from '../../lib/navegar.js';
import { ErrorCarga, plural } from './shared.jsx';
import '../../styles/app.css';
import '../../styles/instructor.css';

const MAX = 200;

/** /instructor/cupos: compra un paquete de accesos a un curso para anotar alumnos más adelante. */
export default function ComprarCupos() {
  const [params] = useSearchParams();
  const state = useApi((signal) => api.instructor.resumen({ signal }), []);
  const [slug, setSlug] = useState(params.get('curso') ?? '');
  const [cantidad, setCantidad] = useState('10');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState(null);

  if (state.status === 'loading') return <PageLoader label="Cargando los cursos…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    return (
      <div className="app-page">
        <div className="container narrow">
          <ErrorCarga state={state} title="No pudimos cargar los cursos" />
        </div>
      </div>
    );
  }

  const cursos = state.data.cursos.filter((c) => c.se_puede_comprar);
  const curso = cursos.find((c) => c.slug === slug) ?? cursos[0] ?? null;
  const n = Number(cantidad);
  const valida = Number.isInteger(n) && n >= 1 && n <= MAX;
  const pagosHabilitados = state.data.pagos_habilitados;

  const comprar = async (e) => {
    e.preventDefault();
    if (!curso || !valida) return;
    setEnviando(true);
    setFallo(null);
    try {
      const { url } = await api.instructor.comprarCupos({ curso: curso.slug, cantidad: n });
      irA(url);
    } catch (err) {
      setFallo(err);
      setEnviando(false);
    }
  };

  return (
    <>
      <title>Comprar cupos · Nexo Vial</title>
      <div className="app-page">
        <div className="container narrow">
          <nav className="module-crumbs" aria-label="Ubicación">
            <Link to="/instructor">
              <Icon name="arrowLeft" size={18} /> Mis alumnos
            </Link>
          </nav>
          <header className="page-head">
            <p className="kicker">Instructor</p>
            <h1>Comprar cupos</h1>
            <p className="muted">
              Cada cupo es para un alumno: cuando lo anotás, tiene acceso al curso desde ese día. Los cupos no vencen, así que podés
              comprarlos ahora y usarlos cuando tengas alumnos nuevos.
            </p>
          </header>

          {!pagosHabilitados ? (
            <Alert tone="warning" className="mb">
              Los pagos online todavía no están habilitados. <a href={helpHref}>Escribinos</a> y te pasamos los datos para pagar por
              transferencia.
            </Alert>
          ) : null}

          {cursos.length === 0 ? (
            <Alert tone="info">Todavía no hay cursos a la venta.</Alert>
          ) : (
            <form className="panel anotar" onSubmit={comprar} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="cupos-curso">
                  Curso
                </label>
                <select id="cupos-curso" className="field__input" value={curso?.slug ?? ''} onChange={(e) => setSlug(e.target.value)}>
                  {cursos.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.titulo}
                    </option>
                  ))}
                </select>
                {curso ? (
                  <p className="field__hint">
                    {formatMoney(curso.precio, curso.moneda)} por alumno · {pluralDias(curso.dias_acceso)} de acceso · tenés{' '}
                    {plural(curso.cupos_disponibles, 'cupo disponible', 'cupos disponibles')}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="cupos-cantidad">
                  Cantidad de cupos
                </label>
                <input
                  id="cupos-cantidad"
                  className="field__input field__input--sm"
                  type="number"
                  min={1}
                  max={MAX}
                  value={cantidad}
                  onChange={(e) => setCantidad(e.target.value)}
                  aria-invalid={!valida ? 'true' : undefined}
                  aria-describedby={!valida ? 'cupos-cantidad-error' : undefined}
                />
                {!valida ? (
                  <p className="field__error" id="cupos-cantidad-error">
                    Ingresá una cantidad entre 1 y {MAX}.
                  </p>
                ) : null}
              </div>

              {curso && valida ? (
                <div className="anotar-resumen" aria-live="polite">
                  <p className="anotar-resumen__total">Total: {formatMoney(curso.precio * n, curso.moneda)}</p>
                  <p className="muted">
                    {plural(n, 'cupo', 'cupos')} × {formatMoney(curso.precio, curso.moneda)}. Pagás con Mercado Pago y, cuando se aprueba el
                    pago, los cupos aparecen en Mis alumnos.
                  </p>
                </div>
              ) : null}
              {fallo ? <Alert tone="danger">{fallo.message}</Alert> : null}

              <button type="submit" className="btn btn--primary btn--lg" disabled={!valida || enviando || !pagosHabilitados}>
                {enviando ? <Spinner /> : <Icon name="card" />} {enviando ? 'Yendo a Mercado Pago…' : 'Comprar con Mercado Pago'}
              </button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
