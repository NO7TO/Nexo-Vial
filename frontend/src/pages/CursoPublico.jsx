import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { Alert } from '../components/Alert.jsx';
import { CourseSteps, PriceCard, ProgramList } from '../components/CourseOffer.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader } from '../components/PageLoader.jsx';
import { formatLongDuration, pluralDias, pluralModulos } from '../lib/format.js';
import '../styles/landing.css';

/** Página pública de un curso (/cursos/:slug): qué incluye, cuánto cuesta y su programa. */
export default function CursoPublico() {
  const { slug } = useParams();
  const { user, status } = useAuth();
  const state = useApi((signal) => api.cursoPublico(slug, { signal }), [slug]);
  const conCuenta = Boolean(user) || status === 'loading';

  if (state.status === 'loading') return <PageLoader label="Cargando el curso…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    const noExiste = state.error.status === 404;
    return (
      <div className="container narrow section">
        <Alert
          tone={noExiste ? 'info' : 'danger'}
          title={noExiste ? 'No encontramos ese curso' : 'No pudimos cargar el curso'}
          action={
            noExiste ? (
              <Link className="btn btn--sm btn--outline" to="/#cursos">
                Ver los cursos
              </Link>
            ) : (
              <button type="button" className="btn btn--sm btn--outline" onClick={state.reload}>
                Reintentar
              </button>
            )
          }
        >
          {noExiste ? 'Puede que el enlace esté incompleto o que el curso ya no esté disponible.' : state.error.message}
        </Alert>
      </div>
    );
  }

  const { curso, modulos } = state.data;
  return (
    <>
      <title>{`${curso.titulo} · Nexo Vial`}</title>
      {curso.descripcion ? <meta name="description" content={curso.descripcion.slice(0, 160)} /> : null}
      <nav className="container course-page__crumbs" aria-label="Ubicación">
        <Link to="/#cursos">
          <Icon name="arrowLeft" size={18} /> Todos los cursos
        </Link>
      </nav>

      <section className="section section--tight-top" aria-labelledby="curso-title">
        <div className="container course">
          <div>
            <p className="kicker">{curso.publicado ? 'Curso online' : 'Borrador (solo lo ves vos)'}</p>
            <h1 id="curso-title">{curso.titulo}</h1>
            {curso.descripcion ? <p className="section__intro">{curso.descripcion}</p> : null}
            <ul className="course-page__meta" aria-label="Datos del curso">
              <li>
                <Icon name="film" size={18} /> {pluralModulos(curso.modulos)} en video
              </li>
              {curso.duracion_segundos ? (
                <li>
                  <Icon name="clock" size={18} /> {formatLongDuration(curso.duracion_segundos)}
                </li>
              ) : null}
              {!curso.gratis ? (
                <li>
                  <Icon name="calendar" size={18} /> {pluralDias(curso.dias_acceso)} de acceso
                </li>
              ) : null}
            </ul>
            <CourseSteps curso={curso} />
          </div>
          <PriceCard curso={curso} conCuenta={conCuenta} />
        </div>
      </section>

      <section className="section section--tint" aria-labelledby="programa-title">
        <div className="container">
          <header className="section__head">
            <p className="kicker">Programa</p>
            <h2 id="programa-title">
              {modulos.length > 1 ? `${modulos.length} módulos, en este orden` : modulos.length ? 'Un módulo' : 'Programa'}
            </h2>
          </header>
          {modulos.length ? (
            <ProgramList modulos={modulos} />
          ) : (
            <Alert tone="info" title="Estamos preparando el contenido">
              Los módulos de este curso se publican pronto.
            </Alert>
          )}
        </div>
      </section>
    </>
  );
}
