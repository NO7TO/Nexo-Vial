import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

const ORIGENES_BUNNY = ['https://player.mediadelivery.net', 'https://iframe.mediadelivery.net'];

/**
 * Reproductor de Bunny Stream (iframe). Los eventos del reproductor llegan por postMessage con el
 * protocolo player.js (https://github.com/embedly/player.js): se escucha `timeupdate`, `pause` y `ended`
 * para informar el avance. No hace falta cargar scripts de terceros.
 */
function BunnyPlayer({ src, title, onTime }) {
  const ref = useRef(null);
  const onTimeRef = useRef(onTime);
  onTimeRef.current = onTime;

  useEffect(() => {
    const iframe = ref.current;
    if (!iframe) return undefined;
    // El reproductor puede responder desde player. o iframe.mediadelivery.net según la versión.
    const origenes = new Set([new URL(src).origin, ...ORIGENES_BUNNY]);
    let destino = '*';
    let suscripto = false;
    let ultimo = { posicion: 0, duracion: 0 };

    // Los pedidos de suscripción no llevan datos sensibles; se envían al origen que respondió «ready».
    const send = (method, value, listener) => {
      iframe.contentWindow?.postMessage(JSON.stringify({ context: 'player.js', version: '0.0.11', method, value, listener }), destino);
    };
    const suscribir = () => {
      if (suscripto) return;
      suscripto = true;
      for (const ev of ['timeupdate', 'pause', 'ended']) send('addEventListener', ev, `nexovial-${ev}`);
    };
    const onMessage = (e) => {
      if (!origenes.has(e.origin) || e.source !== iframe.contentWindow) return;
      destino = e.origin;
      let data = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || data.context !== 'player.js') return;
      if (data.event === 'ready') suscribir();
      else if (data.event === 'timeupdate' && data.value) {
        ultimo = { posicion: Number(data.value.seconds) || 0, duracion: Number(data.value.duration) || ultimo.duracion };
        onTimeRef.current?.(ultimo);
      } else if (data.event === 'pause') onTimeRef.current?.({ ...ultimo, pause: true });
      else if (data.event === 'ended') onTimeRef.current?.({ ...ultimo, ended: true });
    };

    window.addEventListener('message', onMessage);
    // Si el reproductor avisó «ready» antes de que escucháramos, nos suscribimos igual.
    const timer = setTimeout(suscribir, 3000);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
    };
  }, [src]);

  return (
    <div className="player">
      <iframe
        ref={ref}
        src={src}
        title={title}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

/** Videos locales (módulos de ejemplo): MP4 H.264 con alternativa WebM. */
function LocalPlayer({ fuentes, poster, title, inicio = 0, onTime, onExpired }) {
  const [error, setError] = useState(false);
  const report = (e, extra) => onTime?.({ posicion: e.currentTarget.currentTime, duracion: e.currentTarget.duration, ...extra });
  // Retoma desde donde había quedado (si no estaba casi al principio ni al final).
  const retomar = (e) => {
    const v = e.currentTarget;
    if (inicio > 5 && Number.isFinite(v.duration) && inicio < v.duration - 5) v.currentTime = inicio;
  };

  if (error) {
    return (
      <div className="player player--error" role="alert">
        <Icon name="alert" size={28} />
        <p>No pudimos reproducir el video. Puede que el enlace haya vencido.</p>
        <button
          type="button"
          className="btn btn--light btn--sm"
          onClick={() => {
            setError(false);
            onExpired?.();
          }}
        >
          <Icon name="refresh" /> Volver a cargar
        </button>
      </div>
    );
  }
  return (
    <div className="player">
      <video
        controls
        playsInline
        preload="metadata"
        poster={poster ?? undefined}
        aria-label={title}
        onLoadedMetadata={retomar}
        onTimeUpdate={(e) => report(e)}
        onPause={(e) => report(e, { pause: true })}
        onEnded={(e) => report(e, { ended: true })}
      >
        {fuentes.map((f, i) => (
          <source key={f.url} src={f.url} type={f.tipo} onError={i === fuentes.length - 1 ? () => setError(true) : undefined} />
        ))}
      </video>
    </div>
  );
}

export function VideoPlayer({ reproduccion, title, poster, inicio, onTime, onExpired }) {
  if (!reproduccion) return <div className="player player--loading" aria-hidden="true" />;
  if (reproduccion.tipo === 'bunny') return <BunnyPlayer src={reproduccion.embed_url} title={title} onTime={onTime} />;
  return (
    <LocalPlayer
      key={reproduccion.expira_en}
      fuentes={reproduccion.fuentes}
      poster={poster}
      title={title}
      inicio={inicio}
      onTime={onTime}
      onExpired={onExpired}
    />
  );
}
