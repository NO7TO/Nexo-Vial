import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { Alert } from '../components/Alert.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader } from '../components/PageLoader.jsx';
import { EstadoCurso } from '../components/EstadoCurso.jsx';
import { helpHref } from '../config/site.js';
import { firstName, pluralDias, pluralModulos } from '../lib/format.js';
import '../styles/app.css';

/** Cursos que la persona ya está haciendo (o hizo): con acceso, vencidos o con avance. */
const esPropio = (c) => ['acceso_activo', 'acceso_expirado', 'staff'].includes(c.acceso.motivo) || c.resumen.aprobados > 0;

function accion({ acceso, resumen }) {
  if (acceso.motivo === 'acceso_expirado') return 'Renovar';
  if (!acceso.tiene_acceso) return 'Ver el curso';
  if (resumen.completo) return 'Repasar';
  return resumen.aprobados ? 'Continuar' : 'Empezar';
}

function MiCurso({ item, propio }) {
  const { curso, acceso, resumen } = item;
  const to = `/app/cursos/${curso.slug}`;
  const label = accion(item);
  return (
    <li className="my-course">
      <div className="my-course__head">
        <h3 className="my-course__title">
          <Link to={to}>{curso.titulo}</Link>
        </h3>
        <EstadoCurso curso={curso} acceso={acceso} />
      </div>
      {curso.descripcion ? <p className="my-course__desc">{curso.descripcion}</p> : null}
      {!propio ? (
        <p className="muted my-course__empty">
          {pluralModulos(curso.modulos ?? resumen.total)} en video
          {curso.gratis ? ' · gratis' : ` · ${pluralDias(curso.dias_acceso)} de acceso`}
        </p>
      ) : resumen.total ? (
        <div className="my-course__progress">
          <div
            className="progress progress--sm"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={resumen.porcentaje}
            aria-label={`Avance en «${curso.titulo}»`}
          >
            <div className="progress__bar" style={{ width: `${resumen.porcentaje}%` }} />
          </div>
          <span>
            {resumen.aprobados} de {resumen.total} {resumen.total === 1 ? 'módulo aprobado' : 'módulos aprobados'}
            {resumen.completo ? ' · ¡completo!' : ''}
          </span>
        </div>
      ) : (
        <p className="muted my-course__empty">Estamos preparando los módulos de este curso.</p>
      )}
      <Link
        className={`btn btn--sm ${acceso.tiene_acceso || acceso.motivo === 'acceso_expirado' ? 'btn--primary' : 'btn--outline'} my-course__cta`}
        to={to}
        aria-label={`${label}: ${curso.titulo}`}
      >
        {label} <Icon name="arrowRight" />
      </Link>
    </li>
  );
}

/** /app: los cursos de la persona. Con un solo curso publicado va directo a ese curso. */
export default function MisCursos() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const state = useApi((signal) => api.misCursos({ signal }), []);

  if (state.status === 'loading') return <PageLoader label="Cargando tus cursos…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    return (
      <div className="app-page">
        <div className="container narrow">
          <Alert
            tone="danger"
            title="No pudimos cargar tus cursos"
            action={
              <button type="button" className="btn btn--sm btn--outline" onClick={state.reload}>
                Reintentar
              </button>
            }
          >
            {state.error.message}
          </Alert>
        </div>
      </div>
    );
  }

  const { cursos, cuenta } = state.data;
  if (cursos.length === 1) return <Navigate to={`/app/cursos/${cursos[0].curso.slug}${location.search}`} replace />;

  const propios = cursos.filter(esPropio);
  const otros = cursos.filter((c) => !esPropio(c));

  return (
    <>
      <title>Mis cursos · Nexo Vial</title>
      <div className="app-page">
        <div className="container">
          {params.get('bienvenida') ? (
            <Alert tone="success" title={`¡Bienvenido/a, ${firstName(user?.nombre)}!`} className="mb">
              Tu cuenta está lista. Elegí un curso para empezar.
            </Alert>
          ) : null}
          {cuenta && !cuenta.activo ? (
            <Alert tone="danger" title="Tu cuenta está desactivada" className="mb">
              Si creés que es un error, <a href={helpHref}>escribinos</a> y lo revisamos.
            </Alert>
          ) : null}

          <header className="page-head">
            <p className="kicker">Mi cuenta</p>
            <h1>Mis cursos</h1>
            {!propios.length && cursos.length ? <p className="muted">Todavía no empezaste ningún curso. Elegí uno para empezar.</p> : null}
          </header>

          {cursos.length === 0 ? (
            <Alert tone="info" title="Todavía no hay cursos publicados">
              Estamos preparando el contenido. Volvé a entrar en unos días.
            </Alert>
          ) : null}

          {propios.length ? (
            <section aria-labelledby="propios-title" className="my-courses-section">
              <h2 id="propios-title" className="my-courses__title">
                Tus cursos
              </h2>
              <ul className="my-courses">
                {propios.map((c) => (
                  <MiCurso key={c.curso.id} item={c} propio />
                ))}
              </ul>
            </section>
          ) : null}

          {otros.length ? (
            <section aria-labelledby="otros-title" className="my-courses-section">
              <h2 id="otros-title" className="my-courses__title">
                {propios.length ? 'Más cursos' : 'Cursos disponibles'}
              </h2>
              <ul className="my-courses">
                {otros.map((c) => (
                  <MiCurso key={c.curso.id} item={c} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
