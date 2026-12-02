import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../auth/AuthContext.jsx';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { formatDuration } from '../../lib/format.js';
import { clearCatalogoCache } from '../../hooks/useCatalogo.js';
import { fieldErrors } from '../../lib/errors.js';
import { ConfirmButton, CursoSelect, LoadState, PanelHead, VIDEO_ESTADO } from './shared.jsx';

function NuevoModulo({ curso, onCancel }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ titulo: '', seccion: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.titulo.trim().length < 3) {
      setErrors({ titulo: 'El título necesita al menos 3 caracteres.' });
      return;
    }
    setSending(true);
    setError(null);
    try {
      const { modulo } = await api.panel.crearModulo({ curso: curso.id, titulo: form.titulo, seccion: form.seccion });
      navigate(`/panel/modulos/${modulo.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <form className="panel new-module" onSubmit={submit} noValidate>
      <h2>Nuevo módulo</h2>
      <p className="muted">Se crea sin publicar al final de «{curso.titulo}». Después le subís el video y le cargás las preguntas.</p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <FormField
          label="Título"
          name="titulo"
          value={form.titulo}
          onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
          error={errors.titulo}
          maxLength={140}
          required
          autoFocus
        />
        <FormField
          label="Sección (opcional)"
          name="seccion"
          value={form.seccion}
          onChange={(e) => setForm((f) => ({ ...f, seccion: e.target.value }))}
          error={errors.seccion}
          hint="Agrupa módulos en el temario, por ejemplo «Didáctica»."
          maxLength={80}
        />
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {sending ? <Spinner /> : <Icon name="plus" />} Crear módulo
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export default function Modulos() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const cursoId = params.get('curso') ?? undefined;
  const state = useApi((signal) => api.panel.modulos({ curso: cursoId }, { signal }), [cursoId]);
  const curso = state.data?.curso ?? null;
  const [creando, setCreando] = useState(false);
  const [moviendo, setMoviendo] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const loading = LoadState({ state, label: 'Cargando los módulos…' });
  // Borradores que ya cumplen todo para publicarse (video listo).
  const listos = state.data?.modulos.filter((m) => !m.publicado && m.faltantes.length === 0).length ?? 0;

  const publicarListos = async () => {
    setPublicando(true);
    setError(null);
    setAviso(null);
    try {
      const { publicados } = await api.panel.publicarListos(curso.id);
      clearCatalogoCache();
      setAviso(publicados === 1 ? 'Se publicó 1 módulo.' : `Se publicaron ${publicados} módulos.`);
      state.reload();
    } catch (err) {
      setError({ titulo: 'No pudimos publicar los módulos', mensaje: err.message });
    } finally {
      setPublicando(false);
    }
  };

  const mover = async (index, delta) => {
    const lista = state.data.modulos;
    const destino = index + delta;
    if (destino < 0 || destino >= lista.length) return;
    const nueva = lista.slice();
    [nueva[index], nueva[destino]] = [nueva[destino], nueva[index]];
    setMoviendo(true);
    setError(null);
    // Se muestra el cambio al instante y se confirma con la API.
    state.setData((d) => ({ ...d, modulos: nueva.map((m, i) => ({ ...m, orden: i + 1 })) }));
    try {
      const { modulos } = await api.panel.ordenarModulos(
        curso.id,
        nueva.map((m) => m.id),
      );
      clearCatalogoCache();
      const aprobados = new Map(lista.map((m) => [m.id, m.aprobados]));
      state.setData((d) => ({ ...d, modulos: modulos.map((m) => ({ ...m, aprobados: aprobados.get(m.id) ?? 0 })) }));
    } catch (err) {
      setError({ titulo: 'No pudimos cambiar el orden', mensaje: err.message });
      state.reload();
    } finally {
      setMoviendo(false);
    }
  };

  return (
    <>
      <PanelHead
        kicker="Panel"
        title="Módulos"
        actions={
          <>
            {state.data?.bunny_habilitado && curso ? (
              <Link className="btn btn--outline" to={`/panel/modulos/asignar-videos?curso=${curso.id}`}>
                <Icon name="film" /> Asignar videos de Bunny
              </Link>
            ) : null}
            {listos > 0 ? (
              <ConfirmButton
                className="btn btn--teal"
                variant="ok"
                confirmLabel={listos === 1 ? 'Sí, publicar' : `Sí, publicar los ${listos}`}
                warning={`${listos === 1 ? 'Se publica 1 módulo' : `Se publican ${listos} módulos`} con el video listo. Los alumnos los ven en este orden.`}
                onConfirm={publicarListos}
                disabled={publicando}
              >
                {publicando ? <Spinner /> : <Icon name="checkCircle" />} Publicar listos ({listos})
              </ConfirmButton>
            ) : null}
            {!creando && curso ? (
              <button type="button" className="btn btn--primary" onClick={() => setCreando(true)}>
                <Icon name="plus" /> Nuevo módulo
              </button>
            ) : null}
          </>
        }
      >
        <p>
          Cada curso tiene sus módulos. Los alumnos ven los publicados en este orden y avanzan de a uno: para pasar al siguiente tienen que
          ver el video y aprobar la evaluación.
        </p>
      </PanelHead>

      {state.data?.cursos?.length ? (
        <div className="toolbar">
          <CursoSelect
            cursos={state.data.cursos}
            value={curso?.id}
            onChange={(id) => {
              setCreando(false);
              setAviso(null);
              setError(null);
              setParams({ curso: id });
            }}
          />
          {isAdmin && curso ? (
            <Link className="btn btn--sm btn--ghost" to={`/panel/cursos/${curso.id}`}>
              <Icon name="edit" /> Nombre, precio y publicación del curso
            </Link>
          ) : null}
        </div>
      ) : null}

      {creando && curso ? <NuevoModulo curso={curso} onCancel={() => setCreando(false)} /> : null}
      {error ? (
        <Alert tone="danger" title={error.titulo} className="mb">
          {error.mensaje}
        </Alert>
      ) : null}
      {aviso ? (
        <Alert tone="success" className="mb">
          {aviso}
        </Alert>
      ) : null}

      {loading ??
        (!curso ? (
          <Alert
            tone="info"
            title="Todavía no hay cursos"
            action={
              isAdmin ? (
                <Link className="btn btn--sm btn--primary" to="/panel/cursos">
                  Crear un curso
                </Link>
              ) : null
            }
          >
            {isAdmin ? 'Los módulos pertenecen a un curso: creá el primero.' : 'Pedile a un administrador que cree el primer curso.'}
          </Alert>
        ) : state.data.modulos.length === 0 ? (
          <Alert tone="info" title={`«${curso.titulo}» todavía no tiene módulos`}>
            Creá el primero con «Nuevo módulo»
            {state.data.bunny_habilitado ? ' o traelos de Bunny con «Asignar videos de Bunny»' : ''}.
          </Alert>
        ) : (
          <>
            {!state.data.bunny_habilitado ? (
              <Alert tone="warning" title="Bunny Stream sin configurar" className="mb">
                Para subir los videos hay que cargar las claves de Bunny Stream en el servidor (ver docs/videos.md).
              </Alert>
            ) : null}
            <ol className="admin-list" aria-label="Módulos">
              {state.data.modulos.map((m, i) => {
                const v = VIDEO_ESTADO[m.video.estado] ?? VIDEO_ESTADO.sin_video;
                return (
                  <li key={m.id} className="admin-row">
                    <span className="admin-row__num">{m.orden}</span>
                    {m.video.miniatura_url ? (
                      <img className="admin-row__thumb" src={m.video.miniatura_url} alt="" loading="lazy" width="96" height="54" />
                    ) : (
                      <span className="admin-row__thumb admin-row__thumb--empty" aria-hidden="true">
                        <Icon name="film" size={20} />
                      </span>
                    )}
                    <div className="admin-row__body">
                      <Link className="admin-row__title" to={`/panel/modulos/${m.id}`}>
                        {m.titulo}
                      </Link>
                      <div className="admin-row__meta">
                        {m.seccion ? <span>{m.seccion}</span> : null}
                        <span className={`tag ${m.publicado ? 'tag--green' : 'tag--muted'}`}>{m.publicado ? 'Publicado' : 'Borrador'}</span>
                        <span className={`tag ${v.tag}`}>
                          Video: {v.label}
                          {m.video.duracion_segundos ? ` · ${formatDuration(m.video.duracion_segundos)}` : ''}
                        </span>
                        <span className={`tag ${m.preguntas.length ? '' : 'tag--muted'}`}>
                          {!m.preguntas.length
                            ? 'Sin evaluación'
                            : m.preguntas.length === 1
                              ? '1 pregunta'
                              : `${m.preguntas.length} preguntas`}
                        </span>
                        {m.publicado ? <span>{m.aprobados === 1 ? '1 alumno aprobó' : `${m.aprobados} alumnos aprobaron`}</span> : null}
                      </div>
                    </div>
                    <div className="admin-row__actions">
                      <button
                        type="button"
                        className="btn btn--icon btn--ghost"
                        onClick={() => mover(i, -1)}
                        disabled={moviendo || i === 0}
                        aria-label={`Subir «${m.titulo}»`}
                        title="Subir"
                      >
                        <Icon name="arrowUp" />
                      </button>
                      <button
                        type="button"
                        className="btn btn--icon btn--ghost"
                        onClick={() => mover(i, 1)}
                        disabled={moviendo || i === state.data.modulos.length - 1}
                        aria-label={`Bajar «${m.titulo}»`}
                        title="Bajar"
                      >
                        <Icon name="arrowDown" />
                      </button>
                      <Link className="btn btn--sm btn--outline" to={`/panel/modulos/${m.id}`}>
                        <Icon name="edit" /> Editar
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        ))}
    </>
  );
}
