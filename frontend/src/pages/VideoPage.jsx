import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client.js';
import { useCatalog } from '../hooks/useCatalog.js';
import { Alert } from '../components/Alert.jsx';
import { AccessBanner } from '../components/AccessBanner.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader } from '../components/PageLoader.jsx';
import { formatDuration } from '../lib/format.js';
import { renewHref } from '../config/site.js';
import '../styles/app.css';

const MOTIVOS = {
  acceso_expirado: 'Tu acceso a los videos venció.',
  usuario_inactivo: 'Tu cuenta está desactivada.',
  permiso_requerido: 'Este video es exclusivo para organizaciones y requiere autorización de SACSEVI.',
  permiso_vencido: 'Tu autorización para este video venció.',
};

export default function VideoPage() {
  const { id } = useParams();
  const catalog = useCatalog();
  const videoRef = useRef(null);
  const resumeAt = useRef(0);
  const retries = useRef(0);
  const [state, setState] = useState({ status: 'loading' });
  const [playbackError, setPlaybackError] = useState(false);

  const load = useCallback(async () => {
    try {
      // Siempre se pide de nuevo: las URLs de reproducción son temporales.
      const [{ video }, acceso] = await Promise.all([api.video(id), api.videoAccess(id)]);
      setState({ status: 'ready', video, acceso });
    } catch (error) {
      setState({ status: 'error', error });
    }
  }, [id]);

  useEffect(() => {
    resumeAt.current = 0;
    retries.current = 0;
    setPlaybackError(false);
    setState({ status: 'loading' });
    load();
  }, [load]);

  // Si el enlace temporal venció (por ejemplo, tras dejar la pestaña abierta horas),
  // se piden URLs nuevas y se retoma desde el mismo segundo.
  const onError = () => {
    const el = videoRef.current;
    if (!el || state.status !== 'ready') return;
    if (retries.current >= 2) {
      setPlaybackError(true);
      return;
    }
    retries.current += 1;
    resumeAt.current = el.currentTime || 0;
    load();
  };

  const onLoadedMetadata = () => {
    if (resumeAt.current && videoRef.current) videoRef.current.currentTime = resumeAt.current;
  };

  if (state.status === 'loading') return <PageLoader label="Cargando video…" fullHeight />;

  if (state.status === 'error') {
    return (
      <div className="app-page">
        <div className="container narrow">
          <Alert tone="danger" title={state.error?.status === 404 ? 'No encontramos este video' : 'No pudimos cargar el video'}>
            {state.error?.status === 404 ? 'Puede que haya sido retirado del catálogo.' : state.error?.message}
          </Alert>
          <Link className="btn btn--outline" to="/app">
            <Icon name="arrowLeft" /> Volver a mis videos
          </Link>
        </div>
      </div>
    );
  }

  const { video, acceso } = state;
  const lista = catalog.status === 'ready' ? catalog.disponibles : [];
  const pos = lista.findIndex((v) => v.id === video.id);
  const anterior = pos > 0 ? lista[pos - 1] : null;
  const siguiente = pos >= 0 && pos < lista.length - 1 ? lista[pos + 1] : null;

  return (
    <>
      <title>{`${video.titulo} · SACSEVI`}</title>
      <div className="app-page">
        <div className="container">
          <nav className="breadcrumb" aria-label="Ruta de navegación">
            <Link to="/app">Mis videos</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{video.titulo}</span>
          </nav>

          <div className="watch">
            <div className="watch__main">
              {acceso.tiene_acceso ? (
                <div className="player">
                  <video
                    key={acceso.fuentes_expiran_en}
                    ref={videoRef}
                    controls
                    playsInline
                    preload="metadata"
                    poster={video.miniatura_url ?? undefined}
                    controlsList="nodownload"
                    onContextMenu={(e) => e.preventDefault()}
                    onLoadedMetadata={onLoadedMetadata}
                    aria-label={`Video: ${video.titulo}`}
                  >
                    {acceso.fuentes.map((f, i) => (
                      <source key={f.url} src={f.url} type={f.tipo} onError={i === acceso.fuentes.length - 1 ? onError : undefined} />
                    ))}
                    Tu navegador no puede reproducir este video. Probá con una versión actualizada de Chrome, Edge, Firefox o Safari.
                  </video>
                </div>
              ) : (
                <div className="player player--locked">
                  <Icon name="lock" size={32} />
                  <p>{MOTIVOS[acceso.motivo] ?? 'No tenés acceso a este video.'}</p>
                  <a className="btn btn--primary btn--sm" href={renewHref}>
                    Contactar a SACSEVI
                  </a>
                </div>
              )}

              {playbackError ? (
                <Alert tone="danger" title="No pudimos reproducir el video">
                  Recargá la página o probá con una versión actualizada de Chrome, Edge, Firefox o Safari.
                </Alert>
              ) : null}

              <div className="watch__info">
                {video.modulo ? <p className="video-card__module">{video.modulo}</p> : null}
                <h1>{video.titulo}</h1>
                {video.duracion_segundos ? <p className="watch__meta">Duración: {formatDuration(video.duracion_segundos)}</p> : null}
                {video.descripcion ? <p>{video.descripcion}</p> : null}
              </div>

              {!acceso.tiene_acceso && acceso.motivo === 'acceso_expirado' ? <AccessBanner acceso={acceso} /> : null}

              <nav className="prev-next" aria-label="Otros videos">
                {anterior ? (
                  <Link className="btn btn--outline" to={`/app/videos/${anterior.id}`}>
                    <Icon name="arrowLeft" /> Anterior
                  </Link>
                ) : (
                  <span />
                )}
                {siguiente ? (
                  <Link className="btn btn--primary" to={`/app/videos/${siguiente.id}`}>
                    Siguiente <Icon name="arrowRight" />
                  </Link>
                ) : null}
              </nav>
            </div>

            {lista.length > 1 ? (
              <aside className="playlist" aria-labelledby="playlist-title">
                <h2 id="playlist-title">Serie de videos</h2>
                <ol>
                  {lista.map((v, i) => (
                    <li key={v.id}>
                      <Link to={`/app/videos/${v.id}`} aria-current={v.id === video.id ? 'true' : undefined}>
                        <span className="playlist__num">{i + 1}</span>
                        <span className="playlist__title">{v.titulo}</span>
                        {v.duracion_segundos ? <span className="playlist__dur">{formatDuration(v.duracion_segundos)}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ol>
              </aside>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
