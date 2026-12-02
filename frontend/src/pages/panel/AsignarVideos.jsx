import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { clearCatalogoCache } from '../../hooks/useCatalogo.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader, Spinner } from '../../components/PageLoader.jsx';
import { formatDuration } from '../../lib/format.js';
import { CursoSelect, ErrorList, PanelHead, VIDEO_ESTADO } from './shared.jsx';

const MOTIVO = {
  actual: 'Ya asignado',
  titulo: 'Coincide el título',
  numero: 'Coincide el número',
  nuevo: 'Sin módulo: se crea uno nuevo',
  otro_curso: 'Ya está en otro curso: queda donde está',
};

/** Estado editable de cada fila: 'crear' | 'ninguna' | id de un módulo. */
function filasDesde(propuesta) {
  return Object.fromEntries(
    propuesta.map((p) => {
      const destino = p.accion === 'asignar' ? p.modulo_id : p.accion;
      return [p.bunny_id, { destino, original: destino, titulo: p.titulo ?? '', motivo: p.motivo }];
    }),
  );
}

function Resultado({ resultado, curso, onPublicar, publicando, publicados }) {
  return (
    <Alert
      tone="success"
      title={`Listo: ${resultado.asignados === 1 ? '1 video asignado' : `${resultado.asignados} videos asignados`}${
        resultado.creados ? ` y ${resultado.creados === 1 ? '1 módulo nuevo' : `${resultado.creados} módulos nuevos`}` : ''
      }`}
      className="mb"
      action={
        publicados === null ? (
          <button type="button" className="btn btn--sm btn--teal" onClick={onPublicar} disabled={publicando}>
            {publicando ? <Spinner /> : <Icon name="checkCircle" />} Publicar los listos
          </button>
        ) : (
          <Link className="btn btn--sm btn--outline" to={`/panel/modulos?curso=${curso.id}`}>
            Ver módulos
          </Link>
        )
      }
    >
      {publicados === null
        ? 'Los módulos quedaron en borrador. Podés publicar ahora todos los que tienen el video listo (los que Bunny sigue procesando quedan para después).'
        : `Se publicaron ${publicados === 1 ? '1 módulo' : `${publicados} módulos`}. Los alumnos ya los ven en orden.`}
    </Alert>
  );
}

export default function AsignarVideos() {
  const [params, setParams] = useSearchParams();
  const cursoId = params.get('curso') ?? undefined;
  const state = useApi((signal) => api.panel.asignacionBunny({ curso: cursoId }, { signal }), [cursoId]);
  const [filas, setFilas] = useState({});
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [publicando, setPublicando] = useState(false);
  const [publicados, setPublicados] = useState(null);

  // Cada vez que llegan datos nuevos, las filas se rearman con la propuesta (durante el render,
  // para que nunca se vea un estado intermedio sin la propuesta aplicada).
  const [base, setBase] = useState(null);
  if (state.data && base !== state.data) {
    setBase(state.data);
    setFilas(filasDesde(state.data.propuesta));
  }

  const curso = state.data?.curso ?? null;
  const modulos = state.data?.modulos ?? [];
  const videos = state.data?.videos ?? [];
  const volver = curso ? `/panel/modulos?curso=${curso.id}` : '/panel/modulos';

  // Módulos elegidos para más de un video (no se puede aplicar así).
  const repetidos = useMemo(() => {
    const cuenta = new Map();
    for (const f of Object.values(filas)) {
      if (f.destino !== 'crear' && f.destino !== 'ninguna') cuenta.set(f.destino, (cuenta.get(f.destino) ?? 0) + 1);
    }
    return new Set([...cuenta].filter(([, n]) => n > 1).map(([id]) => id));
  }, [filas]);

  const resumen = useMemo(() => {
    const r = { asignar: 0, crear: 0, ninguna: 0, otros: 0 };
    const enOtro = new Set((state.data?.videos ?? []).filter((v) => v.modulo && !v.modulo.en_este_curso).map((v) => v.bunny_id));
    for (const [id, f] of Object.entries(filas)) {
      if (f.destino === 'ninguna' && enOtro.has(id)) r.otros += 1;
      else r[f.destino === 'crear' || f.destino === 'ninguna' ? f.destino : 'asignar'] += 1;
    }
    return r;
  }, [filas, state.data]);

  const titulosInvalidos = Object.values(filas).some((f) => f.destino === 'crear' && f.titulo.trim().length < 3);

  if (state.status === 'loading') return <PageLoader label="Leyendo la biblioteca de Bunny…" />;
  if (state.status === 'error' && !state.data) {
    return (
      <>
        <PanelHead kicker="Módulos" title="Asignar videos de Bunny" />
        <Alert
          tone={state.error.code === 'bunny_no_configurado' ? 'warning' : 'danger'}
          title={state.error.code === 'bunny_no_configurado' ? 'Bunny Stream sin configurar' : 'No pudimos leer la biblioteca'}
          action={
            <Link className="btn btn--sm btn--outline" to={volver}>
              Volver
            </Link>
          }
        >
          {state.error.message}
        </Alert>
      </>
    );
  }

  const set = (id, cambios) => setFilas((f) => ({ ...f, [id]: { ...f[id], ...cambios } }));

  const aplicar = async () => {
    setAplicando(true);
    setError(null);
    try {
      const asignaciones = videos.map((v) => {
        const f = filas[v.bunny_id];
        if (f.destino === 'ninguna') return { accion: 'ninguna', bunny_id: v.bunny_id };
        if (f.destino === 'crear') return { accion: 'crear', bunny_id: v.bunny_id, titulo: f.titulo.trim() };
        return { accion: 'asignar', bunny_id: v.bunny_id, modulo_id: f.destino };
      });
      const r = await api.panel.aplicarAsignacion(curso.id, asignaciones);
      clearCatalogoCache();
      setResultado(r);
      setPublicados(null);
      state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setAplicando(false);
    }
  };

  const publicar = async () => {
    setPublicando(true);
    setError(null);
    try {
      const { publicados: n } = await api.panel.publicarListos(curso.id);
      clearCatalogoCache();
      setPublicados(n);
    } catch (err) {
      setError(err);
    } finally {
      setPublicando(false);
    }
  };

  return (
    <>
      <title>Asignar videos de Bunny · Panel · Nexo Vial</title>
      <nav className="module-crumbs" aria-label="Ubicación">
        <Link to={volver}>
          <Icon name="arrowLeft" size={18} /> Módulos{curso ? ` de «${curso.titulo}»` : ''}
        </Link>
      </nav>
      <PanelHead kicker="Módulos" title="Asignar videos de Bunny">
        <p>
          Estos son los videos de la biblioteca. Revisá a qué módulo del curso va cada uno: el sistema ya propone uno por título o número.
          Los que no coinciden con ningún módulo se crean como módulos nuevos, en borrador y sin preguntas (se las podés agregar después).
          Los videos que ya están en otro curso quedan donde están, salvo que los elijas a mano.
        </p>
      </PanelHead>

      {state.data?.cursos?.length > 1 ? (
        <div className="toolbar">
          <CursoSelect
            cursos={state.data.cursos}
            value={curso?.id}
            label="Asignar al curso"
            onChange={(id) => {
              setResultado(null);
              setPublicados(null);
              setError(null);
              setParams({ curso: id });
            }}
          />
        </div>
      ) : null}

      {resultado ? (
        <Resultado resultado={resultado} curso={curso} onPublicar={publicar} publicando={publicando} publicados={publicados} />
      ) : null}
      {error ? (
        <div className="mb">
          <ErrorList error={error} />
        </div>
      ) : null}

      {videos.length === 0 ? (
        <Alert tone="info" title="La biblioteca está vacía">
          Subí los videos en el panel de Bunny (Stream → tu biblioteca → Upload) y volvé a esta página.
        </Alert>
      ) : (
        <>
          <p className="assign-summary">
            <strong>{videos.length === 1 ? '1 video' : `${videos.length} videos`}</strong>
            <span>{resumen.asignar} a módulos existentes</span>
            <span>{resumen.crear} módulos nuevos</span>
            {resumen.ninguna ? <span>{resumen.ninguna} sin asignar</span> : null}
            {resumen.otros ? <span>{resumen.otros} en otros cursos</span> : null}
          </p>
          <div className="table-wrap">
            <table className="table table--panel assign-table">
              <thead>
                <tr>
                  <th scope="col">Video en Bunny</th>
                  <th scope="col">Va al módulo</th>
                </tr>
              </thead>
              <tbody>
                {videos.map((v) => {
                  const f = filas[v.bunny_id] ?? { destino: 'crear', titulo: '' };
                  const e = VIDEO_ESTADO[v.estado] ?? VIDEO_ESTADO.procesando;
                  const repetido = repetidos.has(f.destino);
                  const selectId = `destino-${v.bunny_id}`;
                  return (
                    <tr key={v.bunny_id}>
                      <td>
                        <div className="assign-video">
                          {v.miniatura_url ? (
                            <img src={v.miniatura_url} alt="" width="96" height="54" loading="lazy" />
                          ) : (
                            <span className="admin-row__thumb admin-row__thumb--empty" aria-hidden="true">
                              <Icon name="film" size={18} />
                            </span>
                          )}
                          <div>
                            <span className="table__title">{v.titulo || 'Sin título'}</span>
                            <span className="assign-video__meta">
                              <span className={`tag ${e.tag}`}>{e.label}</span>
                              {v.duracion_segundos ? <span>{formatDuration(v.duracion_segundos)}</span> : null}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={selectId}>
                          Módulo para «{v.titulo}»
                        </label>
                        <select
                          id={selectId}
                          className={`field__input field__input--sm assign-select ${repetido ? 'is-invalid' : ''}`}
                          value={f.destino}
                          onChange={(ev) => set(v.bunny_id, { destino: ev.target.value })}
                          aria-invalid={repetido ? 'true' : undefined}
                        >
                          <option value="crear">Crear módulo nuevo</option>
                          <option value="ninguna">No asignar</option>
                          <optgroup label={curso ? `Módulos de «${curso.titulo}»` : 'Módulos del curso'}>
                            {modulos.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.orden}. {m.titulo}
                                {m.video.proveedor === 'bunny' && m.video.bunny_id && m.video.bunny_id !== v.bunny_id
                                  ? ' (ya tiene video)'
                                  : ''}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        {f.destino === 'crear' ? (
                          <>
                            <label className="sr-only" htmlFor={`titulo-${v.bunny_id}`}>
                              Título del módulo nuevo para «{v.titulo}»
                            </label>
                            <input
                              id={`titulo-${v.bunny_id}`}
                              className="field__input field__input--sm assign-title"
                              value={f.titulo}
                              maxLength={140}
                              onChange={(ev) => set(v.bunny_id, { titulo: ev.target.value })}
                              placeholder="Título del módulo nuevo"
                            />
                          </>
                        ) : null}
                        <small className={`assign-hint ${repetido ? 'assign-hint--error' : ''}`}>
                          {repetido
                            ? 'Este módulo está elegido para más de un video.'
                            : f.destino === f.original
                              ? (MOTIVO[f.motivo] ?? '')
                              : f.destino === 'crear'
                                ? 'Se crea un módulo nuevo'
                                : f.destino === 'ninguna'
                                  ? 'Este video no se asigna'
                                  : 'Elegido a mano'}
                        </small>
                        {v.modulo && !v.modulo.en_este_curso ? (
                          <small className="assign-hint">
                            En «{v.modulo.curso?.titulo}», módulo {v.modulo.orden}
                            {f.destino !== 'ninguna' ? ': si lo asignás acá, sale de ese curso.' : '.'}
                          </small>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="form-actions assign-actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={aplicar}
              disabled={aplicando || repetidos.size > 0 || titulosInvalidos}
            >
              {aplicando ? <Spinner /> : <Icon name="check" />} Aplicar asignación
            </button>
            <Link className="btn btn--ghost" to={volver}>
              Cancelar
            </Link>
            {titulosInvalidos ? (
              <span className="assign-hint assign-hint--error">Los módulos nuevos necesitan un título de al menos 3 letras.</span>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}
