import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { clearCatalogoCache } from '../../hooks/useCatalogo.js';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { fieldErrors } from '../../lib/errors.js';
import { formatMoney } from '../../lib/format.js';
import { ConfirmButton, ErrorList, LoadState, MercadoPagoAviso, PanelHead } from './shared.jsx';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const toForm = (c) => ({
  titulo: c.titulo,
  descripcion: c.descripcion ?? '',
  slug: c.slug,
  gratis: Boolean(c.gratis),
  precio: c.precio ? String(c.precio) : '',
  moneda: c.moneda ?? 'UYU',
  dias_acceso: String(c.dias_acceso ?? 90),
});

const numero = (v) => (v === '' ? 0 : Number(String(v).replace(',', '.')));

/** Lo que se envía a la API (y se compara para saber si hay cambios sin guardar). */
const toPayload = (f) => ({
  titulo: f.titulo.trim(),
  descripcion: f.descripcion.trim(),
  slug: f.slug.trim().toLowerCase(),
  gratis: f.gratis,
  precio: numero(f.precio),
  moneda: f.moneda,
  dias_acceso: Number(f.dias_acceso),
});

function validar(f) {
  const e = {};
  if (f.titulo.trim().length < 3) e.titulo = 'El nombre necesita al menos 3 caracteres.';
  const slug = f.slug.trim().toLowerCase();
  if (slug.length < 3 || !SLUG_RE.test(slug)) e.slug = 'Usá al menos 3 caracteres: letras sin tildes, números y guiones.';
  const precio = numero(f.precio);
  if (!Number.isFinite(precio) || precio < 0) e.precio = 'Ingresá un precio válido (0 o más).';
  const dias = Number(f.dias_acceso);
  if (!Number.isInteger(dias) || dias < 1 || dias > 3650) e.dias_acceso = 'Ingresá una cantidad de días entre 1 y 3650.';
  return e;
}

function Editor({ inicial, mercadopago, onCurso }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [curso, setCurso] = useState(inicial);
  const [form, setForm] = useState(() => toForm(inicial));
  const [guardado, setGuardado] = useState(() => JSON.stringify(toPayload(toForm(inicial))));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [aviso, setAviso] = useState(params.get('nuevo') ? `Creamos el curso «${inicial.titulo}» en borrador.` : null);
  const [error, setError] = useState(null);

  const dirty = useMemo(() => JSON.stringify(toPayload(form)) !== guardado, [form, guardado]);

  // Cambios sin guardar: el navegador avisa antes de cerrar la pestaña o recargar.
  useEffect(() => {
    if (!dirty) return undefined;
    const avisar = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [dirty]);

  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const aplicar = (c, mensaje) => {
    const nuevo = { ...curso, ...c };
    setCurso(nuevo);
    onCurso(nuevo);
    clearCatalogoCache();
    setAviso(mensaje);
    return nuevo;
  };

  const guardar = async (e) => {
    e?.preventDefault();
    setAviso(null);
    setError(null);
    const local = validar(form);
    setErrors(local);
    if (Object.keys(local).length) {
      setError({ message: 'Revisá los campos marcados antes de guardar.' });
      return;
    }
    setSaving(true);
    try {
      const { curso: c } = await api.panel.guardarCurso(curso.id, toPayload(form));
      const nuevo = aplicar(c, 'Guardamos los cambios del curso.');
      const f = toForm(nuevo);
      setForm(f);
      setGuardado(JSON.stringify(toPayload(f)));
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const publicar = async (publicado) => {
    setAviso(null);
    setError(null);
    setSaving(true);
    try {
      const { curso: c } = await api.panel.guardarCurso(curso.id, { publicado });
      aplicar(c, publicado ? 'El curso está publicado: ya aparece en el sitio.' : 'El curso pasó a borrador: ya no aparece en el sitio.');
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
      await api.panel.eliminarCurso(curso.id);
      clearCatalogoCache();
      navigate('/panel/cursos', { replace: true });
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  const sinPrecio = !curso.gratis && !(curso.precio > 0);
  // Lo decide la API (módulos, alumnos, cobros y cupos); las compras que nunca se pagaron no cuentan.
  const eliminacion = curso.eliminacion ?? { posible: false, motivo: null, pagos_sin_completar: 0 };
  const precioForm = numero(form.precio);
  const origen = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <>
      <title>{`${curso.titulo} · Cursos · Panel · Nexo Vial`}</title>
      <nav className="module-crumbs" aria-label="Ubicación">
        <Link to="/panel/cursos">
          <Icon name="arrowLeft" size={18} /> Cursos
        </Link>
      </nav>
      <PanelHead
        kicker="Curso"
        title={curso.titulo}
        actions={
          <>
            <Link className="btn btn--outline" to={`/panel/modulos?curso=${curso.id}`}>
              <Icon name="layers" /> Módulos ({curso.modulos ?? 0})
            </Link>
            <Link className="btn btn--outline" to={`/cursos/${curso.slug}`} target="_blank" rel="noopener">
              <Icon name="eye" /> Ver en el sitio
            </Link>
          </>
        }
      />

      <section className={`publish-bar ${curso.publicado ? 'publish-bar--on' : ''}`} aria-label="Publicación">
        <div>
          <p className="publish-bar__state">
            <span className={`tag ${curso.publicado ? 'tag--green' : 'tag--muted'}`}>{curso.publicado ? 'Publicado' : 'Borrador'}</span>
            {curso.publicado ? 'El curso aparece en el sitio.' : 'El curso todavía no aparece en el sitio.'}
          </p>
          {!curso.modulos_publicados ? <p className="muted">Todavía no tiene módulos publicados.</p> : null}
          {sinPrecio ? (
            <p className="muted">
              Sin precio: no se puede comprar (los alumnos ven un botón para escribirles). Marcalo como gratis o ponele precio.
            </p>
          ) : null}
          {dirty ? <p className="muted">Guardá los cambios antes de publicar.</p> : null}
        </div>
        {curso.publicado ? (
          <button type="button" className="btn btn--outline" onClick={() => publicar(false)} disabled={saving}>
            Pasar a borrador
          </button>
        ) : (
          <button type="button" className="btn btn--teal" onClick={() => publicar(true)} disabled={saving || dirty}>
            <Icon name="checkCircle" /> Publicar
          </button>
        )}
      </section>

      {aviso ? (
        <Alert tone="success" className="mb">
          {aviso}
          {params.get('nuevo') && aviso.startsWith('Creamos')
            ? ' Completá la descripción, agregale módulos y publicalo cuando esté listo.'
            : ''}
        </Alert>
      ) : null}
      {error ? (
        <div className="mb">
          <ErrorList error={error} />
        </div>
      ) : null}

      <form onSubmit={guardar} noValidate>
        <section className="panel" aria-labelledby="datos-title">
          <h2 id="datos-title">Datos del curso</h2>
          <FormField
            label="Nombre del curso"
            name="titulo"
            value={form.titulo}
            onChange={set('titulo')}
            error={errors.titulo}
            maxLength={140}
            required
          />
          <div className="field">
            <label className="field__label" htmlFor="descripcion">
              Descripción (opcional)
            </label>
            <textarea
              id="descripcion"
              className="field__input"
              rows={4}
              maxLength={2000}
              value={form.descripcion}
              onChange={set('descripcion')}
              placeholder="Para quién es y qué se aprende. Se muestra en el sitio, en la tarjeta y en la página del curso."
            />
          </div>
          <FormField
            label="Dirección del curso"
            name="slug"
            value={form.slug}
            onChange={set('slug')}
            error={errors.slug}
            maxLength={60}
            autoCapitalize="none"
            spellCheck={false}
            hint={`${origen}/cursos/${form.slug.trim().toLowerCase() || '…'} · Si la cambiás, los enlaces que ya compartiste dejan de funcionar.`}
          />
        </section>

        <section className="panel" aria-labelledby="precio-title">
          <h2 id="precio-title">Precio y acceso</h2>
          <MercadoPagoAviso mercadopago={mercadopago} />
          <div className="check">
            <input id="gratis" type="checkbox" checked={form.gratis} onChange={set('gratis')} />
            <label htmlFor="gratis">
              <strong>Curso gratuito.</strong> Se hace con solo crear la cuenta, sin pago y sin vencimiento.
            </label>
          </div>
          <div className="form-grid">
            <FormField
              label="Precio"
              name="precio"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={form.precio}
              onChange={set('precio')}
              error={errors.precio}
              disabled={form.gratis}
              hint={
                form.gratis
                  ? 'No se cobra: el curso es gratis.'
                  : precioForm > 0
                    ? `Se cobra ${formatMoney(precioForm, form.moneda)}.`
                    : 'Sin precio no se muestra el botón de pago.'
              }
            />
            <div className="field">
              <label className="field__label" htmlFor="moneda">
                Moneda
              </label>
              <select id="moneda" className="field__input" value={form.moneda} onChange={set('moneda')} disabled={form.gratis}>
                <option value="UYU">Pesos uruguayos (UYU)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </div>
            <FormField
              label="Días de acceso"
              name="dias_acceso"
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              value={form.dias_acceso}
              onChange={set('dias_acceso')}
              error={errors.dias_acceso}
              disabled={form.gratis}
              hint="Desde el día del pago. Si renueva antes de vencer, se suman."
            />
          </div>
          <p className="muted">
            Los cambios de precio y días valen para las compras nuevas: no cambian los pagos ni los accesos que ya existen.
          </p>
        </section>

        <div className={`save-bar ${dirty ? 'save-bar--dirty' : ''}`}>
          <span>{dirty ? 'Tenés cambios sin guardar.' : 'No hay cambios sin guardar.'}</span>
          <div className="save-bar__actions">
            {dirty ? (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setForm(toForm(curso));
                  setErrors({});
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

      <section className="panel panel--danger" aria-labelledby="eliminar-title">
        <h2 id="eliminar-title">Eliminar curso</h2>
        <p>
          Solo se puede eliminar un curso sin módulos, sin alumnos, sin cupos de instructores y sin cobros. Si ya tuvo alumnos, pasalo a
          borrador: deja de aparecer en el sitio y se conserva el historial.
        </p>
        <ConfirmButton
          className="btn btn--danger"
          confirmLabel="Sí, eliminar el curso"
          warning={`¿Eliminar «${curso.titulo}»? ${
            eliminacion.pagos_sin_completar
              ? `También se ${
                  eliminacion.pagos_sin_completar === 1
                    ? 'borra una compra que se inició y nunca se pagó'
                    : `borran ${eliminacion.pagos_sin_completar} compras que se iniciaron y nunca se pagaron`
                } (no se cobró nada). `
              : ''
          }Esta acción no se puede deshacer.`}
          onConfirm={eliminar}
          disabled={saving || !eliminacion.posible}
        >
          <Icon name="trash" /> Eliminar curso
        </ConfirmButton>
        {!eliminacion.posible && eliminacion.motivo ? <p className="muted">{eliminacion.motivo}</p> : null}
      </section>
    </>
  );
}

export default function CursoEditor() {
  const { id } = useParams();
  const state = useApi((signal) => api.panel.curso(id, { signal }), [id]);
  if (state.status === 'error' && !state.data && state.error.status === 404) {
    return (
      <Alert
        tone="info"
        title="No encontramos ese curso"
        action={
          <Link className="btn btn--sm btn--outline" to="/panel/cursos">
            Volver a los cursos
          </Link>
        }
      >
        {state.error.message}
      </Alert>
    );
  }
  const loading = LoadState({ state, label: 'Cargando el curso…' });
  if (loading) return loading;
  return (
    <Editor
      key={id}
      inicial={state.data.curso}
      mercadopago={state.data.mercadopago}
      onCurso={(curso) => state.setData((d) => ({ ...d, curso }))}
    />
  );
}
