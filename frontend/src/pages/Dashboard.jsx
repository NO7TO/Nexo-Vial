import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCatalog } from '../hooks/useCatalog.js';
import { AccessBanner } from '../components/AccessBanner.jsx';
import { VideoCard, VideoCardSkeleton } from '../components/VideoCard.jsx';
import { Alert } from '../components/Alert.jsx';
import { firstName, pluralDias } from '../lib/format.js';
import { SITE } from '../config/site.js';
import '../styles/app.css';

export default function Dashboard() {
  const { user, clearSession } = useAuth();
  const catalog = useCatalog();
  const [params] = useSearchParams();
  const bienvenida = params.get('bienvenida') === '1';

  // Si la sesión venció mientras la página estaba abierta, vuelve al login.
  useEffect(() => {
    if (catalog.status === 'error' && catalog.error?.status === 401) clearSession();
  }, [catalog.status, catalog.error, clearSession]);

  const acceso = catalog.acceso;
  const conAcceso = acceso?.tiene_acceso;

  return (
    <>
      <title>Mis videos · SACSEVI</title>
      <div className="app-page">
        <div className="container">
          <header className="page-head">
            <p className="kicker">Capacitación online</p>
            <h1>Hola, {firstName(user?.nombre)}</h1>
            <p className="page-head__sub">Esta es tu serie de videos de manejo preventivo.</p>
          </header>

          {bienvenida && conAcceso ? (
            <Alert tone="info" title="¡Te damos la bienvenida!" className="mb">
              Tu cuenta está lista y tu acceso de {pluralDias(SITE.diasDeAcceso)} ya empezó. Elegí un video para comenzar.
            </Alert>
          ) : null}

          {catalog.status === 'error' && catalog.error?.status !== 401 ? (
            <Alert
              tone="danger"
              title="No pudimos cargar tus videos"
              action={
                <button type="button" className="btn btn--sm btn--outline" onClick={catalog.reload}>
                  Reintentar
                </button>
              }
            >
              {catalog.error?.message}
            </Alert>
          ) : null}

          {acceso ? <AccessBanner acceso={acceso} /> : null}

          {catalog.status === 'loading' ? (
            <div className="video-grid" aria-busy="true" aria-label="Cargando videos">
              {Array.from({ length: 3 }, (_, i) => (
                <VideoCardSkeleton key={i} />
              ))}
            </div>
          ) : null}

          {catalog.status === 'ready' && conAcceso ? (
            <section aria-labelledby="videos-title" className="videos">
              <h2 id="videos-title" className="videos__title">
                Tus videos <span className="count">{catalog.disponibles.length}</span>
              </h2>
              {catalog.disponibles.length ? (
                <div className="video-grid">
                  {catalog.disponibles.map((v, i) => (
                    <VideoCard key={v.id} video={v} priority={i < 3} />
                  ))}
                </div>
              ) : (
                <p className="empty">Todavía no hay videos publicados. Volvé a revisar en unos días.</p>
              )}
              {catalog.requierenPermiso > 0 ? (
                <p className="hidden-note">
                  Hay {catalog.requierenPermiso === 1 ? '1 contenido adicional' : `${catalog.requierenPermiso} contenidos adicionales`} para
                  organizaciones que requieren autorización de SACSEVI.
                </p>
              ) : null}
            </section>
          ) : null}

          {catalog.status === 'ready' && !conAcceso ? (
            <div className="locked">
              <p>
                Los {catalog.ocultos} videos de la serie no están disponibles porque tu acceso no está vigente. Cuando se renueve, vas a
                volver a verlos acá.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
