import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { formatDuration } from '../../lib/format.js';
import { Pager, SearchBox, VIDEO_ESTADO } from './shared.jsx';

const SINCRONIZAR_CADA_MS = 10_000;

/** Botón que pide una segunda confirmación en el lugar (sin ventanas emergentes). */
export function ConfirmButton({ children, confirmLabel, warning, onConfirm, disabled, className = 'btn btn--outline' }) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) {
    return (
      <button type="button" className={className} onClick={() => setAbierto(true)} disabled={disabled}>
        {children}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label="Confirmación">
      {warning ? <p>{warning}</p> : null}
      <div className="confirm__actions">
        <button
          type="button"
          className="btn btn--sm btn--danger"
          onClick={() => {
            setAbierto(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function BunnyPicker({ moduloId, onAsignado, onClose }) {
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [asignando, setAsignando] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, status: 'loading' }));
    api.panel
      .videosBunny({ buscar, pagina }, { signal: ctrl.signal })
      .then((data) => setState({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setState({ status: 'error', data: null, error: err });
      });
    return () => ctrl.abort();
  }, [buscar, pagina]);

  const asignar = async (video) => {
    setAsignando(video.bunny_id);
    setError(null);
    try {
      const { modulo } = await api.panel.asignarVideo(moduloId, video.bunny_id);
      onAsignado(modulo);
    } catch (err) {
      setError(err.message);
    } finally {
      setAsignando(null);
    }
  };

  const paginas = state.data ? Math.max(1, Math.ceil(state.data.total / 100)) : 1;

  return (
    <div className="picker">
      <div className="picker__head">
        <h3>Videos en la biblioteca de Bunny Stream</h3>
        <button type="button" className="btn btn--icon btn--ghost" onClick={onClose} aria-label="Cerrar la biblioteca">
          <Icon name="close" />
        </button>
      </div>
      <SearchBox
        value={buscar}
        onChange={(v) => {
          setBuscar(v);
          setPagina(1);
        }}
        label="Buscar videos"
        placeholder="Título del video"
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {state.status === 'loading' ? (
        <p className="muted">
          <Spinner /> Cargando videos…
        </p>
      ) : state.status === 'error' ? (
        <Alert tone="danger">{state.error.message}</Alert>
      ) : state.data.videos.length === 0 ? (
        <p className="muted">No hay videos{buscar ? ' que coincidan con la búsqueda' : ' en la biblioteca'}.</p>
      ) : (
        <ul className="picker__list">
          {state.data.videos.map((v) => {
            const e = VIDEO_ESTADO[v.estado] ?? VIDEO_ESTADO.procesando;
            const propio = v.modulo?.id === moduloId;
            return (
              <li key={v.bunny_id} className="picker__item">
                {v.miniatura_url ? (
                  <img src={v.miniatura_url} alt="" width="96" height="54" loading="lazy" />
                ) : (
                  <span className="admin-row__thumb admin-row__thumb--empty" aria-hidden="true">
                    <Icon name="film" size={18} />
                  </span>
                )}
                <div className="picker__body">
                  <strong>{v.titulo || 'Sin título'}</strong>
                  <span className="picker__meta">
                    <span className={`tag ${e.tag}`}>{e.label}</span>
                    {v.duracion_segundos ? <span>{formatDuration(v.duracion_segundos)}</span> : null}
                    {v.modulo && !propio ? <span className="tag tag--amber">Ya está en el módulo {v.modulo.orden}</span> : null}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn--sm btn--outline"
                  onClick={() => asignar(v)}
                  disabled={propio || asignando !== null || v.estado === 'error'}
                >
                  {asignando === v.bunny_id ? <Spinner /> : null} {propio ? 'Asignado' : 'Usar este video'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Pager pagina={pagina} paginas={paginas} onChange={setPagina} />
    </div>
  );
}

/**
 * Video del módulo: subida directa del navegador a Bunny Stream (TUS, reanudable ante cortes),
 * elección de un video que ya está en la biblioteca y estado de la codificación.
 */
export function VideoManager({ modulo, bunnyHabilitado, onModulo }) {
  const video = modulo.video;
  const [upload, setUpload] = useState(null);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const tusRef = useRef(null);

  // Si se sale de la página durante la subida, se pide confirmación al navegador.
  useEffect(() => {
    if (!upload) return undefined;
    const aviso = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [upload]);

  useEffect(() => () => tusRef.current?.abort(), []);

  // Mientras Bunny codifica, se consulta el estado cada 10 s.
  const procesando = video.proveedor === 'bunny' && video.estado === 'procesando' && !upload;
  useEffect(() => {
    if (!procesando) return undefined;
    const t = setInterval(() => {
      api.panel
        .sincronizarVideo(modulo.id)
        .then(({ modulo: m }) => onModulo(m))
        .catch(() => {});
    }, SINCRONIZAR_CADA_MS);
    return () => clearInterval(t);
  }, [procesando, modulo.id, onModulo]);

  const accion = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      const { modulo: m } = await fn();
      onModulo(m);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const subir = async (file) => {
    if (!file) return;
    setError(null);
    if (file.type && !file.type.startsWith('video/')) {
      setError('Elegí un archivo de video (MP4, MOV, MKV…).');
      return;
    }
    setUpload({ nombre: file.name, progreso: 0 });
    try {
      const { subida, titulo } = await api.panel.iniciarSubida(modulo.id);
      onModulo((m) => ({ ...m, publicado: false, video: { ...m.video, proveedor: 'bunny', estado: 'subiendo', listo: false } }));
      const { Upload } = await import('tus-js-client');
      await new Promise((resolve, reject) => {
        const up = new Upload(file, {
          endpoint: subida.endpoint,
          retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
          headers: subida.headers,
          metadata: { filetype: file.type || 'video/mp4', title: titulo },
          storeFingerprintForResuming: false,
          onProgress: (enviados, total) => setUpload((u) => (u ? { ...u, progreso: total ? Math.floor((enviados / total) * 100) : 0 } : u)),
          onError: reject,
          onSuccess: resolve,
        });
        tusRef.current = up;
        up.start();
      });
      tusRef.current = null;
      setUpload(null);
      const { modulo: m } = await api.panel.sincronizarVideo(modulo.id);
      onModulo(m);
    } catch (err) {
      tusRef.current = null;
      setUpload(null);
      setError(err?.message ? `No pudimos subir el video: ${err.message}` : 'No pudimos subir el video.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const cancelarSubida = () => {
    tusRef.current?.abort(true);
    tusRef.current = null;
    setUpload(null);
    setError('Cancelaste la subida. El video quedó incompleto: volvé a subirlo o elegí otro.');
  };

  const e = VIDEO_ESTADO[video.estado] ?? VIDEO_ESTADO.sin_video;

  return (
    <div className="video-manager">
      <div className="video-manager__current">
        {video.miniatura_url ? (
          <img className="video-manager__thumb" src={video.miniatura_url} alt="" width="240" height="135" />
        ) : (
          <span className="video-manager__thumb video-manager__thumb--empty" aria-hidden="true">
            <Icon name="film" size={32} />
          </span>
        )}
        <div>
          <p className="video-manager__status">
            <span className={`tag ${e.tag}`}>{e.label}</span>
            {video.duracion_segundos ? <span>{formatDuration(video.duracion_segundos)}</span> : null}
            {video.proveedor === 'local' ? <span className="muted">Video de ejemplo guardado en el servidor</span> : null}
            {video.proveedor === 'bunny' ? <span className="muted">Bunny Stream</span> : null}
          </p>
          {video.estado === 'procesando' ? (
            <p className="muted">
              <Spinner /> Bunny está procesando el video. Puede tardar unos minutos; esta página se actualiza sola.
            </p>
          ) : null}
          {video.estado === 'subiendo' && !upload ? (
            <p className="muted">La subida no terminó (puede que se haya cortado). Volvé a subir el archivo.</p>
          ) : null}
          {video.estado === 'error' ? <p className="field__error">Bunny no pudo procesar el video. Probá subirlo de nuevo.</p> : null}
          {video.bunny_id ? <p className="video-manager__id">ID en Bunny: {video.bunny_id}</p> : null}
        </div>
      </div>

      {upload ? (
        <div className="upload" aria-live="polite">
          <p>
            Subiendo <strong>{upload.nombre}</strong>… {upload.progreso} %
          </p>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={upload.progreso}
            aria-label="Avance de la subida"
          >
            <div className="progress__bar" style={{ width: `${upload.progreso}%` }} />
          </div>
          <p className="muted">No cierres esta página hasta que termine. Si se corta la conexión, la subida se reanuda sola.</p>
          <button type="button" className="btn btn--sm btn--ghost" onClick={cancelarSubida}>
            Cancelar subida
          </button>
        </div>
      ) : null}

      {error ? (
        <Alert tone="danger" className="mt">
          {error}
        </Alert>
      ) : null}

      {!bunnyHabilitado ? (
        <Alert tone="info" className="mt" title="Bunny Stream sin configurar">
          Para subir videos hay que cargar las claves de Bunny Stream en el servidor (ver docs/videos.md).
        </Alert>
      ) : !upload ? (
        <div className="video-manager__actions">
          <input
            ref={inputRef}
            type="file"
            accept="video/*"
            className="sr-only"
            tabIndex={-1}
            aria-label="Archivo de video"
            onChange={(ev) => subir(ev.target.files?.[0])}
            disabled={busy}
          />
          {modulo.publicado && video.listo ? (
            <ConfirmButton
              className="btn btn--primary"
              confirmLabel="Sí, reemplazar"
              warning="El módulo está publicado: al reemplazar el video se despublica hasta que el nuevo esté listo y lo vuelvas a publicar."
              onConfirm={() => inputRef.current?.click()}
              disabled={busy}
            >
              <Icon name="upload" /> Reemplazar video
            </ConfirmButton>
          ) : (
            <button type="button" className="btn btn--primary" onClick={() => inputRef.current?.click()} disabled={busy}>
              <Icon name="upload" /> {video.proveedor === 'ninguno' ? 'Subir video' : 'Subir otro video'}
            </button>
          )}
          <button type="button" className="btn btn--outline" onClick={() => setPicker((v) => !v)} disabled={busy} aria-expanded={picker}>
            <Icon name="film" /> Elegir de la biblioteca
          </button>
          {video.proveedor === 'bunny' ? (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => accion(() => api.panel.sincronizarVideo(modulo.id))}
              disabled={busy}
            >
              {busy ? <Spinner /> : <Icon name="refresh" />} Actualizar estado
            </button>
          ) : null}
          {video.proveedor !== 'ninguno' ? (
            <ConfirmButton
              className="btn btn--ghost btn--danger-ghost"
              confirmLabel="Sí, quitar el video"
              warning="El módulo queda sin video y se despublica. El archivo no se borra de Bunny."
              onConfirm={() => accion(() => api.panel.quitarVideo(modulo.id))}
              disabled={busy}
            >
              <Icon name="trash" /> Quitar video
            </ConfirmButton>
          ) : null}
        </div>
      ) : null}

      {picker && bunnyHabilitado && !upload ? (
        <BunnyPicker
          moduloId={modulo.id}
          onClose={() => setPicker(false)}
          onAsignado={(m) => {
            setPicker(false);
            onModulo(m);
          }}
        />
      ) : null}
    </div>
  );
}
