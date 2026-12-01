import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCurso } from '../hooks/useCurso.js';
import { AccessCard } from '../components/AccessCard.jsx';
import { Alert } from '../components/Alert.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader } from '../components/PageLoader.jsx';
import { firstName, formatDuration } from '../lib/format.js';
import '../styles/app.css';

const ESTADOS = {
  aprobado: { label: 'Aprobado', tag: 'tag--green', accion: 'Repasar' },
  evaluacion: { label: 'Falta la evaluación', tag: 'tag--teal', accion: 'Responder' },
  en_curso: { label: 'En curso', tag: 'tag--teal', accion: 'Continuar' },
  disponible: { label: 'Disponible', tag: 'tag', accion: 'Empezar' },
  bloqueado: { label: 'Bloqueado', tag: 'tag--muted', accion: null },
};

function ModuleRow({ m, actual }) {
  const e = ESTADOS[m.estado] ?? ESTADOS.disponible;
  const bloqueado = m.estado === 'bloqueado';
  const contenido = (
    <>
      <span className={`module-row__num module-row__num--${m.estado}`} aria-hidden="true">
        {m.estado === 'aprobado' ? <Icon name="check" size={18} /> : bloqueado ? <Icon name="lock" size={16} /> : m.orden}
      </span>
      <span className="module-row__body">
        {m.seccion ? <span className="module-row__section">{m.seccion}</span> : null}
        <span className="module-row__title">
          <span className="sr-only">Módulo {m.orden}: </span>
          {m.titulo}
        </span>
        <span className="module-row__meta">
          {m.duracion_segundos ? (
            <span>
              <Icon name="clock" size={15} /> {formatDuration(m.duracion_segundos)}
            </span>
          ) : null}
          {m.preguntas ? <span>{m.preguntas === 1 ? '1 pregunta' : `${m.preguntas} preguntas`}</span> : null}
          <span className={`tag ${e.tag}`}>{e.label}</span>
        </span>
      </span>
      {e.accion ? (
        <span className={`btn btn--sm ${actual ? 'btn--primary' : 'btn--outline'} module-row__cta`} aria-hidden="true">
          {e.accion}
        </span>
      ) : null}
    </>
  );
  return (
    <li className={`module-row ${actual ? 'module-row--actual' : ''} ${bloqueado ? 'module-row--locked' : ''}`}>
      {bloqueado ? (
        <div className="module-row__inner" title="Se desbloquea al aprobar el módulo anterior">
          {contenido}
        </div>
      ) : (
        <Link className="module-row__inner" to={`/app/modulos/${m.id}`}>
          {contenido}
        </Link>
      )}
    </li>
  );
}

export default function Curso() {
  const { user, setAcceso } = useAuth();
  const publico = useCurso();
  const [params] = useSearchParams();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  const load = useCallback(
    async (signal) => {
      try {
        const data = await api.estadoCurso({ signal });
        setState({ status: 'ready', data, error: null });
        setAcceso(data.acceso);
      } catch (error) {
        if (error.name === 'AbortError') return;
        setState({ status: 'error', data: null, error });
      }
    },
    [setAcceso],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  if (state.status === 'loading') return <PageLoader label="Cargando tu curso…" fullHeight />;
  if (state.status === 'error') {
    return (
      <div className="app-page">
        <div className="container narrow">
          <Alert
            tone="danger"
            title="No pudimos cargar el curso"
            action={
              <button className="btn btn--sm btn--outline" onClick={() => load()}>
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

  const { acceso, resumen, modulos } = state.data;
  const curso = publico.data?.curso;
  const actual = modulos.find((m) => m.id === resumen.modulo_actual);

  return (
    <>
      <title>Mi curso · Nexo Vial</title>
      <div className="app-page">
        <div className="container">
          {params.get('bienvenida') ? (
            <Alert tone="success" title={`¡Bienvenido/a, ${firstName(user?.nombre)}!`} className="mb">
              Tu cuenta está lista.{' '}
              {acceso.tiene_acceso ? 'Ya podés empezar el primer módulo.' : 'Cuando compres el curso se habilitan los módulos.'}
            </Alert>
          ) : null}

          <header className="course-head">
            <div className="course-head__text">
              <p className="kicker">Mi curso</p>
              <h1>{curso?.titulo ?? 'Capacitación a instructores de escuelas de conducir'}</h1>
              <p className="course-head__sub">
                Los módulos se habilitan en orden: al terminar el video respondés la evaluación y, si la aprobás, se desbloquea el
                siguiente.
              </p>
            </div>
            <div className="course-head__progress" aria-label="Avance del curso">
              <p className="course-head__count">
                <strong>{resumen.aprobados}</strong> de {resumen.total} módulos aprobados
              </p>
              <div
                className="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={resumen.porcentaje}
                aria-label="Porcentaje del curso aprobado"
              >
                <div className="progress__bar" style={{ width: `${resumen.porcentaje}%` }} />
              </div>
              {acceso.tiene_acceso && actual ? (
                <Link className="btn btn--primary" to={`/app/modulos/${actual.id}`}>
                  {resumen.aprobados ? 'Continuar' : 'Empezar'} · Módulo {actual.orden} <Icon name="arrowRight" />
                </Link>
              ) : null}
            </div>
          </header>

          <div className="course-access">
            <AccessCard acceso={acceso} curso={curso} />
          </div>

          {resumen.completo ? (
            <section className="done" aria-labelledby="done-title">
              <Icon name="award" size={40} />
              <div>
                <h2 id="done-title">¡Completaste el curso!</h2>
                <p>Aprobaste los {resumen.total} módulos. Podés volver a ver cualquiera cuando quieras mientras tu acceso esté vigente.</p>
              </div>
            </section>
          ) : null}

          {modulos.length ? (
            <ol className="module-list" aria-label="Módulos del curso">
              {modulos.map((m) => (
                <ModuleRow key={m.id} m={m} actual={acceso.tiene_acceso && m.id === resumen.modulo_actual} />
              ))}
            </ol>
          ) : (
            <Alert tone="info" title="Todavía no hay módulos publicados">
              Estamos preparando el contenido. Volvé a entrar en unos días.
            </Alert>
          )}
        </div>
      </div>
    </>
  );
}
