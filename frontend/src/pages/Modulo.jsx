import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Alert } from '../components/Alert.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader } from '../components/PageLoader.jsx';
import { Quiz } from '../components/Quiz.jsx';
import { VideoPlayer } from '../components/VideoPlayer.jsx';
import { useWatchProgress } from '../hooks/useWatchProgress.js';
import { formatDate, formatDuration } from '../lib/format.js';
import '../styles/app.css';

const SIN_ACCESO = new Set(['sin_compra', 'acceso_expirado', 'usuario_inactivo']);

function ErrorModulo({ error, onRetry }) {
  // La API indica a qué curso pertenece el módulo (para comprarlo o ver el avance).
  const alCurso = error.datos?.curso ? `/app/cursos/${error.datos.curso}` : '/app';
  if (error.code === 'modulo_bloqueado') {
    return (
      <Alert
        tone="info"
        title="Este módulo todavía está bloqueado"
        action={
          <Link className="btn btn--sm btn--outline" to={alCurso}>
            Ir al curso
          </Link>
        }
      >
        Se habilita cuando apruebes la evaluación de los módulos anteriores.
      </Alert>
    );
  }
  if (SIN_ACCESO.has(error.code)) {
    return (
      <Alert
        tone="warning"
        title="No tenés acceso a este módulo"
        action={
          <Link className="btn btn--sm btn--primary" to={alCurso}>
            Ver opciones
          </Link>
        }
      >
        {error.message}
      </Alert>
    );
  }
  if (error.status === 404) {
    return (
      <Alert
        tone="info"
        title="No encontramos este módulo"
        action={
          <Link className="btn btn--sm btn--outline" to="/app">
            Ir a mis cursos
          </Link>
        }
      >
        Puede que lo hayan quitado del curso o que el enlace esté incompleto.
      </Alert>
    );
  }
  return (
    <Alert
      tone="danger"
      title="No pudimos cargar el módulo"
      action={
        <button type="button" className="btn btn--sm btn--outline" onClick={onRetry}>
          Reintentar
        </button>
      }
    >
      {error.message}
    </Alert>
  );
}

function ModuloView({ id }) {
  const { isStaff } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [repro, setRepro] = useState({ status: 'idle', data: null, error: null });
  const [recienVisto, setRecienVisto] = useState(false);

  const load = useCallback(
    async (signal) => {
      try {
        const data = await api.modulo(id, { signal });
        setState({ status: 'ready', data, error: null });
      } catch (error) {
        if (error.name === 'AbortError') return;
        setState({ status: 'error', data: null, error });
      }
    },
    [id],
  );

  const loadRepro = useCallback(
    async (signal) => {
      setRepro({ status: 'loading', data: null, error: null });
      try {
        const data = await api.reproduccion(id, { signal });
        setRepro({ status: 'ready', data, error: null });
      } catch (error) {
        if (error.name === 'AbortError') return;
        setRepro({ status: 'error', data: null, error });
      }
    },
    [id],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const modulo = state.data?.modulo;
  const videoDisponible = Boolean(modulo?.video_disponible);
  useEffect(() => {
    if (!videoDisponible) return undefined;
    const ctrl = new AbortController();
    loadRepro(ctrl.signal);
    return () => ctrl.abort();
  }, [videoDisponible, loadRepro]);

  const watch = useWatchProgress(id, {
    inicialVisto: Boolean(modulo?.progreso.video_visto),
    inicialPosicion: modulo?.progreso.posicion_max ?? 0,
    duracion: modulo?.duracion_segundos ?? 0,
    onVisto: () => {
      setRecienVisto(true);
      // Sin evaluación, ver el video aprueba el módulo: se recarga para habilitar el siguiente.
      if (!state.data?.modulo.preguntas.length) {
        load();
        return;
      }
      setState((s) =>
        s.data && s.data.modulo.estado !== 'aprobado'
          ? { ...s, data: { ...s.data, modulo: { ...s.data.modulo, estado: 'evaluacion' } } }
          : s,
      );
    },
  });

  // Al aprobar se actualiza el estado local: el módulo queda aprobado y se habilita el siguiente.
  const onResult = useCallback((res) => {
    setState((s) => {
      if (!s.data) return s;
      const aprobado = res.aprobado || Boolean(s.data.modulo.progreso.aprobado_en);
      return {
        ...s,
        data: {
          ...s.data,
          modulo: { ...s.data.modulo, estado: aprobado ? 'aprobado' : s.data.modulo.estado, progreso: res.progreso },
          siguiente: s.data.siguiente ? { ...s.data.siguiente, desbloqueado: s.data.siguiente.desbloqueado || res.aprobado } : null,
          resumen: res.resumen,
        },
      };
    });
  }, []);

  if (state.status === 'loading') return <PageLoader label="Cargando el módulo…" fullHeight />;
  if (state.status === 'error') {
    return (
      <div className="app-page">
        <div className="container narrow">
          <ErrorModulo error={state.error} onRetry={() => load()} />
        </div>
      </div>
    );
  }

  const { curso, anterior, siguiente, resumen } = state.data;
  const alCurso = `/app/cursos/${curso.slug}`;
  const aprobado = modulo.estado === 'aprobado';
  const puedeEvaluar = watch.visto || isStaff;
  const sinPreguntas = !modulo.preguntas.length;

  return (
    <>
      <title>{`Módulo ${modulo.orden}: ${modulo.titulo} · Nexo Vial`}</title>
      <div className="app-page module-page">
        <div className="container">
          <nav className="module-crumbs" aria-label="Ubicación">
            <Link to={alCurso}>
              <Icon name="arrowLeft" size={18} /> {curso.titulo}
            </Link>
            {!modulo.vista_previa ? (
              <span>
                Módulo {modulo.orden} de {resumen.total}
              </span>
            ) : null}
          </nav>

          {modulo.vista_previa ? (
            <Alert tone="warning" title="Vista previa" className="mb">
              {modulo.publicado
                ? 'Estás viendo este módulo como instructor.'
                : 'Este módulo todavía no está publicado: los alumnos no lo ven. Podés publicarlo desde el panel.'}
            </Alert>
          ) : null}

          <header className="module-head">
            <div>
              {modulo.seccion ? <p className="kicker">{modulo.seccion}</p> : null}
              <h1>
                <span className="module-head__num">Módulo {modulo.orden}</span> {modulo.titulo}
              </h1>
              {modulo.descripcion ? <p className="module-head__desc">{modulo.descripcion}</p> : null}
            </div>
            <ul className="module-head__meta" aria-label="Datos del módulo">
              {modulo.duracion_segundos ? (
                <li>
                  <Icon name="clock" size={16} /> {formatDuration(modulo.duracion_segundos)}
                </li>
              ) : null}
              <li>
                <Icon name="help" size={16} />{' '}
                {sinPreguntas ? 'Sin evaluación' : modulo.preguntas.length === 1 ? '1 pregunta' : `${modulo.preguntas.length} preguntas`}
              </li>
              {aprobado ? (
                <li className="tag tag--green">
                  <Icon name="check" size={14} /> Aprobado
                </li>
              ) : null}
            </ul>
          </header>

          <section className="module-video" aria-label="Video del módulo">
            {!videoDisponible ? (
              <div className="player player--empty">
                <Icon name="film" size={32} />
                <p>El video de este módulo todavía no está disponible.</p>
              </div>
            ) : repro.status === 'error' ? (
              <div className="player player--error" role="alert">
                <Icon name="alert" size={28} />
                <p>{repro.error.message}</p>
                <button type="button" className="btn btn--light btn--sm" onClick={() => loadRepro()}>
                  <Icon name="refresh" /> Reintentar
                </button>
              </div>
            ) : (
              <VideoPlayer
                reproduccion={repro.data}
                title={`Video del módulo ${modulo.orden}: ${modulo.titulo}`}
                poster={modulo.miniatura_url}
                inicio={modulo.progreso.posicion_max}
                onTime={watch.report}
                onExpired={() => loadRepro()}
              />
            )}

            {videoDisponible ? (
              <div className={`watch-status ${watch.visto ? 'watch-status--done' : ''}`} aria-live="polite">
                {watch.visto ? (
                  <p>
                    <Icon name="checkCircle" size={20} /> Video completado.{' '}
                    {!aprobado && !sinPreguntas ? <a href="#evaluacion">Responder la evaluación</a> : null}
                  </p>
                ) : (
                  <>
                    <p>
                      <Icon name="play" size={18} />{' '}
                      {sinPreguntas
                        ? 'Este módulo no tiene evaluación: se aprueba al terminar de ver el video.'
                        : 'Mirá el video completo para habilitar la evaluación.'}
                    </p>
                    {watch.porcentaje > 0 ? (
                      <div className="watch-status__bar">
                        <div
                          className="progress progress--sm"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={watch.porcentaje}
                          aria-label="Avance del video"
                        >
                          <div className="progress__bar" style={{ width: `${watch.porcentaje}%` }} />
                        </div>
                        <span>{watch.porcentaje} %</span>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
          </section>

          {recienVisto && !aprobado && !sinPreguntas ? (
            <Alert tone="success" title="¡Terminaste el video!" className="mb">
              Ya podés responder la evaluación. <a href="#evaluacion">Ir a las preguntas</a>
            </Alert>
          ) : null}

          <section id="evaluacion" className="module-quiz" aria-label="Evaluación">
            {aprobado && modulo.progreso.aprobado_en ? (
              <div className="approved">
                <Icon name="award" size={32} />
                <div>
                  <h2>{sinPreguntas ? 'Completaste este módulo' : 'Aprobaste este módulo'}</h2>
                  <p>
                    {sinPreguntas
                      ? `Lo completaste el ${formatDate(modulo.progreso.aprobado_en)}. Podés volver a ver el video cuando quieras.`
                      : `Lo aprobaste el ${formatDate(modulo.progreso.aprobado_en)}. Podés repasar el video y volver a responder las preguntas cuando quieras: tu aprobación queda guardada.`}
                  </p>
                </div>
                {siguiente ? (
                  <Link className="btn btn--primary" to={`/app/modulos/${siguiente.id}`}>
                    Módulo {siguiente.orden} <Icon name="arrowRight" />
                  </Link>
                ) : (
                  <Link className="btn btn--primary" to={alCurso}>
                    {resumen.completo ? 'Ver mi curso' : 'Volver al curso'} <Icon name="arrowRight" />
                  </Link>
                )}
              </div>
            ) : null}

            {sinPreguntas ? (
              isStaff && !aprobado ? (
                <Alert tone="info" title="Este módulo no tiene evaluación">
                  Los alumnos lo aprueban al terminar de ver el video. Si querés agregar preguntas, hacelo desde el panel.
                </Alert>
              ) : null
            ) : puedeEvaluar ? (
              <Quiz modulo={modulo} onResult={onResult} />
            ) : (
              <div className="quiz-locked">
                <Icon name="lock" size={28} />
                <div>
                  <h2>Evaluación del módulo</h2>
                  <p>
                    Se habilita cuando termines de ver el video. Son{' '}
                    {modulo.preguntas.length === 1 ? 'una pregunta' : `${modulo.preguntas.length} preguntas`} y{' '}
                    {modulo.minimo_aprobacion >= 100
                      ? 'tenés que responder bien todas'
                      : `necesitás ${modulo.minimo_aprobacion} % de aciertos`}{' '}
                    para avanzar al módulo siguiente.
                  </p>
                </div>
              </div>
            )}
          </section>

          <nav className="module-nav" aria-label="Módulos">
            {anterior ? (
              <Link className="module-nav__link" to={`/app/modulos/${anterior.id}`}>
                <Icon name="arrowLeft" />
                <span>
                  <small>Anterior · Módulo {anterior.orden}</small>
                  {anterior.titulo}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {siguiente ? (
              siguiente.desbloqueado ? (
                <Link className="module-nav__link module-nav__link--next" to={`/app/modulos/${siguiente.id}`}>
                  <span>
                    <small>Siguiente · Módulo {siguiente.orden}</small>
                    {siguiente.titulo}
                  </span>
                  <Icon name="arrowRight" />
                </Link>
              ) : (
                <span
                  className="module-nav__link module-nav__link--next module-nav__link--locked"
                  title="Se habilita al aprobar este módulo"
                >
                  <span>
                    <small>Siguiente · Módulo {siguiente.orden}</small>
                    {siguiente.titulo}
                  </span>
                  <Icon name="lock" />
                </span>
              )
            ) : null}
          </nav>
        </div>
      </div>
    </>
  );
}

/** Cada módulo se monta de cero (estado, reproductor y evaluación) al navegar entre módulos. */
export default function Modulo() {
  const { id } = useParams();
  return <ModuloView key={id} id={id} />;
}
