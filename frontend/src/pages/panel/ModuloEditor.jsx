import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader, Spinner } from '../../components/PageLoader.jsx';
import { clearCatalogoCache } from '../../hooks/useCatalogo.js';
import { fieldErrors } from '../../lib/errors.js';
import { ConfirmButton, ErrorList, PanelHead } from './shared.jsx';
import { QuestionsEditor, toFormPreguntas, toPayloadPreguntas, validarPreguntas } from './QuestionsEditor.jsx';
import { VideoManager } from './VideoManager.jsx';

const toForm = (m) => ({
  titulo: m.titulo,
  seccion: m.seccion ?? '',
  descripcion: m.descripcion ?? '',
  minimo_aprobacion: String(m.minimo_aprobacion ?? 100),
  preguntas: toFormPreguntas(m.preguntas),
});

/** Lo que se compara para saber si hay cambios sin guardar. */
const firma = (f) =>
  JSON.stringify({
    titulo: f.titulo.trim(),
    seccion: f.seccion.trim(),
    descripcion: f.descripcion.trim(),
    minimo_aprobacion: Number(f.minimo_aprobacion),
    preguntas: toPayloadPreguntas(f.preguntas),
  });

/** Mover el módulo a otro curso: queda al final de ese curso. */
function MoverDeCurso({ modulo, cursos, onMovido, disabled }) {
  const [destino, setDestino] = useState(modulo.curso ?? '');
  const [moviendo, setMoviendo] = useState(false);
  const [error, setError] = useState(null);
  const actual = cursos.find((c) => c.id === modulo.curso);
  const elegido = cursos.find((c) => c.id === destino);

  const mover = async () => {
    setMoviendo(true);
    setError(null);
    try {
      const { modulo: m } = await api.panel.guardarModulo(modulo.id, { curso: destino });
      clearCatalogoCache();
      onMovido(m, elegido);
    } catch (err) {
      setError(err.message);
    } finally {
      setMoviendo(false);
    }
  };

  if (cursos.length < 2) {
    return <p className="muted">Este módulo es de «{actual?.titulo ?? '—'}». Si creás otro curso, desde acá lo podés mover.</p>;
  }
  return (
    <>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="manage__row">
        <label className="field__label" htmlFor="curso-destino">
          Curso
        </label>
        <select
          id="curso-destino"
          className="field__input field__input--sm"
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          disabled={disabled || moviendo}
        >
          {cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.titulo}
              {c.publicado ? '' : ' (borrador)'}
            </option>
          ))}
        </select>
        {destino !== modulo.curso ? (
          <ConfirmButton
            className="btn btn--sm btn--outline"
            variant="ok"
            confirmLabel="Sí, mover"
            warning={`El módulo pasa al final de «${elegido?.titulo}». Los alumnos de «${actual?.titulo}» dejan de verlo; su avance en este módulo se conserva.`}
            onConfirm={mover}
            disabled={disabled || moviendo}
          >
            {moviendo ? <Spinner /> : <Icon name="arrowRight" />} Mover a este curso
          </ConfirmButton>
        ) : null}
      </div>
    </>
  );
}

function Editor({ inicial, cursos, bunnyHabilitado }) {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [modulo, setModulo] = useState(inicial);
  const [form, setForm] = useState(() => toForm(inicial));
  const [guardado, setGuardado] = useState(() => firma(toForm(inicial)));
  const [saving, setSaving] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const [qErrors, setQErrors] = useState({});

  const dirty = useMemo(() => firma(form) !== guardado, [form, guardado]);

  // Cambios sin guardar: el navegador avisa antes de cerrar la pestaña o recargar.
  useEffect(() => {
    if (!dirty) return undefined;
    const aviso = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [dirty]);

  // Respuestas del video (subida, sincronización): solo actualizan los datos del servidor, no el formulario.
  const onModulo = useCallback((m) => setModulo((actual) => (typeof m === 'function' ? m(actual) : m)), []);

  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const guardar = async (e) => {
    e?.preventDefault();
    setAviso(null);
    setError(null);
    const local = {};
    if (form.titulo.trim().length < 3) local.titulo = 'El título necesita al menos 3 caracteres.';
    const minimo = Number(form.minimo_aprobacion);
    if (!Number.isInteger(minimo) || minimo < 1 || minimo > 100) local.minimo_aprobacion = 'Ingresá un número entre 1 y 100.';
    const pe = validarPreguntas(form.preguntas);
    setErrors(local);
    setQErrors(pe);
    if (Object.keys(local).length || Object.keys(pe).length) {
      setError({ message: 'Revisá los campos marcados antes de guardar.' });
      return false;
    }

    setSaving(true);
    try {
      const { modulo: m } = await api.panel.guardarModulo(modulo.id, {
        titulo: form.titulo,
        seccion: form.seccion,
        descripcion: form.descripcion,
        minimo_aprobacion: minimo,
        preguntas: toPayloadPreguntas(form.preguntas),
      });
      const nuevo = toForm(m);
      setModulo(m);
      setForm(nuevo);
      setGuardado(firma(nuevo));
      setAviso('Guardamos los cambios.');
      clearCatalogoCache();
      return true;
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publicar = async (publicado) => {
    setAviso(null);
    setError(null);
    setSaving(true);
    try {
      const { modulo: m } = await api.panel.guardarModulo(modulo.id, { publicado });
      setModulo(m);
      setAviso(publicado ? 'El módulo está publicado: los alumnos ya lo ven.' : 'El módulo pasó a borrador: los alumnos ya no lo ven.');
      clearCatalogoCache();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.panel.eliminarModulo(modulo.id);
      clearCatalogoCache();
      navigate(`/panel/modulos?curso=${modulo.curso}`, { replace: true });
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  const faltantes = modulo.faltantes ?? [];
  const curso = cursos.find((c) => c.id === modulo.curso);

  return (
    <>
      <title>{`Módulo ${modulo.orden}: ${modulo.titulo} · Panel · Nexo Vial`}</title>
      <nav className="module-crumbs" aria-label="Ubicación">
        <Link to={`/panel/modulos?curso=${modulo.curso}`}>
          <Icon name="arrowLeft" size={18} /> Módulos{curso ? ` de «${curso.titulo}»` : ''}
        </Link>
      </nav>
      <PanelHead
        kicker={`Módulo ${modulo.orden}${curso ? ` · ${curso.titulo}` : ''}`}
        title={modulo.titulo}
        actions={
          <Link className="btn btn--outline" to={`/app/modulos/${modulo.id}`} target="_blank" rel="noopener">
            <Icon name="eye" /> Vista previa
          </Link>
        }
      />

      <section className={`publish-bar ${modulo.publicado ? 'publish-bar--on' : ''}`} aria-label="Publicación">
        <div>
          <p className="publish-bar__state">
            <span className={`tag ${modulo.publicado ? 'tag--green' : 'tag--muted'}`}>{modulo.publicado ? 'Publicado' : 'Borrador'}</span>
            {modulo.publicado ? 'Los alumnos ven este módulo.' : 'Los alumnos todavía no ven este módulo.'}
          </p>
          {!modulo.publicado && faltantes.length ? <p className="muted">Para publicarlo falta {faltantes.join(' y ')}.</p> : null}
          {!modulo.preguntas.length ? <p className="muted">Sin preguntas: los alumnos lo aprueban al terminar de ver el video.</p> : null}
          {dirty ? <p className="muted">Guardá los cambios antes de publicar.</p> : null}
        </div>
        {modulo.publicado ? (
          <button type="button" className="btn btn--outline" onClick={() => publicar(false)} disabled={saving}>
            Pasar a borrador
          </button>
        ) : (
          <button type="button" className="btn btn--teal" onClick={() => publicar(true)} disabled={saving || dirty || faltantes.length > 0}>
            <Icon name="checkCircle" /> Publicar
          </button>
        )}
      </section>

      {aviso ? (
        <Alert tone="success" className="mb">
          {aviso}
        </Alert>
      ) : null}
      {error ? (
        <div className="mb">
          <ErrorList error={error} />
        </div>
      ) : null}

      <section className="panel" aria-labelledby="video-title">
        <h2 id="video-title">Video</h2>
        <VideoManager modulo={modulo} bunnyHabilitado={bunnyHabilitado} onModulo={onModulo} />
      </section>

      <form onSubmit={guardar} noValidate>
        <section className="panel" aria-labelledby="datos-title">
          <h2 id="datos-title">Datos del módulo</h2>
          <div className="form-grid">
            <FormField
              label="Título"
              name="titulo"
              value={form.titulo}
              onChange={set('titulo')}
              error={errors.titulo}
              maxLength={140}
              required
            />
            <FormField
              label="Sección (opcional)"
              name="seccion"
              value={form.seccion}
              onChange={set('seccion')}
              error={errors.seccion}
              maxLength={80}
              hint="Agrupa módulos en el temario."
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="descripcion">
              Descripción (opcional)
            </label>
            <textarea
              id="descripcion"
              className="field__input"
              rows={3}
              maxLength={2000}
              value={form.descripcion}
              onChange={set('descripcion')}
              placeholder="De qué trata el módulo. Se muestra en el temario y arriba del video."
            />
          </div>
          <FormField
            label="Mínimo para aprobar (%)"
            name="minimo_aprobacion"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            value={form.minimo_aprobacion}
            onChange={set('minimo_aprobacion')}
            error={errors.minimo_aprobacion}
            hint="Con 100 % hay que responder bien todas las preguntas para avanzar."
          />
        </section>

        <section className="panel" aria-labelledby="preguntas-title">
          <h2 id="preguntas-title">Evaluación</h2>
          <p className="muted">
            Las preguntas aparecen al terminar el video. Los alumnos ven qué preguntas respondieron mal, pero no cuál era la correcta hasta
            aprobar. Si una misma evaluación cubre dos videos seguidos, dejá el primero sin preguntas: se aprueba al terminar de verlo.
          </p>
          <QuestionsEditor preguntas={form.preguntas} onChange={(preguntas) => setForm((f) => ({ ...f, preguntas }))} errores={qErrors} />
        </section>

        <div className={`save-bar ${dirty ? 'save-bar--dirty' : ''}`}>
          <span>{dirty ? 'Tenés cambios sin guardar.' : 'No hay cambios sin guardar.'}</span>
          <div className="save-bar__actions">
            {dirty ? (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  const original = toForm(modulo);
                  setForm(original);
                  setErrors({});
                  setQErrors({});
                }}
                disabled={saving}
              >
                Descartar
              </button>
            ) : null}
            <button type="submit" className="btn btn--primary" disabled={saving || !dirty}>
              {saving ? <Spinner /> : <Icon name="check" />} Guardar cambios
            </button>
          </div>
        </div>
      </form>

      <section className="panel" aria-labelledby="curso-title">
        <h2 id="curso-title">Curso</h2>
        <MoverDeCurso
          key={modulo.curso}
          modulo={modulo}
          cursos={cursos}
          disabled={saving}
          onMovido={(m, destino) => {
            setModulo(m);
            setAviso(`Movimos el módulo a «${destino?.titulo}»: quedó como módulo ${m.orden}.`);
          }}
        />
      </section>

      {isAdmin ? (
        <section className="panel panel--danger" aria-labelledby="eliminar-title">
          <h2 id="eliminar-title">Eliminar módulo</h2>
          <p>Se borran el módulo, sus preguntas y el avance de los alumnos en él. El video no se borra de Bunny. No se puede deshacer.</p>
          <ConfirmButton
            className="btn btn--danger"
            confirmLabel="Sí, eliminar el módulo"
            warning={`¿Eliminar «${modulo.titulo}»? Esta acción no se puede deshacer.`}
            onConfirm={eliminar}
            disabled={saving}
          >
            <Icon name="trash" /> Eliminar módulo
          </ConfirmButton>
        </section>
      ) : null}
    </>
  );
}

export default function ModuloEditor() {
  const { id } = useParams();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  const load = useCallback(
    async (signal) => {
      setState({ status: 'loading', data: null, error: null });
      try {
        const data = await api.panel.modulo(id, { signal });
        setState({ status: 'ready', data, error: null });
      } catch (error) {
        if (error.name !== 'AbortError') setState({ status: 'error', data: null, error });
      }
    },
    [id],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  if (state.status === 'loading') return <PageLoader label="Cargando el módulo…" />;
  if (state.status === 'error') {
    return (
      <Alert
        tone="danger"
        title={state.error.status === 404 ? 'No encontramos ese módulo' : 'No pudimos cargar el módulo'}
        action={
          <Link className="btn btn--sm btn--outline" to="/panel/modulos">
            Volver a los módulos
          </Link>
        }
      >
        {state.error.message}
      </Alert>
    );
  }
  return <Editor key={id} inicial={state.data.modulo} cursos={state.data.cursos ?? []} bunnyHabilitado={state.data.bunny_habilitado} />;
}
