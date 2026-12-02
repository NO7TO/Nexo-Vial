import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { clearCatalogoCache } from '../../hooks/useCatalogo.js';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { fieldErrors } from '../../lib/errors.js';
import { LoadState, MercadoPagoAviso, PanelHead, PrecioTag } from './shared.jsx';

function NuevoCurso({ onCancel }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ titulo: '', precio: '', moneda: 'UYU', dias_acceso: '90' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (form.titulo.trim().length < 3) local.titulo = 'El nombre necesita al menos 3 caracteres.';
    const precio = form.precio === '' ? 0 : Number(String(form.precio).replace(',', '.'));
    if (!Number.isFinite(precio) || precio < 0) local.precio = 'Ingresá un precio válido (0 o más).';
    const dias = Number(form.dias_acceso);
    if (!Number.isInteger(dias) || dias < 1 || dias > 3650) local.dias_acceso = 'Entre 1 y 3650 días.';
    setErrors(local);
    if (Object.keys(local).length) return;

    setSending(true);
    setError(null);
    try {
      const { curso } = await api.panel.crearCurso({ titulo: form.titulo.trim(), precio, moneda: form.moneda, dias_acceso: dias });
      navigate(`/panel/cursos/${curso.id}?nuevo=1`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <form className="panel new-module" onSubmit={submit} noValidate>
      <h2>Nuevo curso</h2>
      <p className="muted">Se crea en borrador: no aparece en el sitio hasta que lo publiques. Después le agregás los módulos.</p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <FormField
        label="Nombre del curso"
        name="titulo"
        value={form.titulo}
        onChange={set('titulo')}
        error={errors.titulo}
        maxLength={140}
        required
        autoFocus
      />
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
          hint="Lo podés definir después."
        />
        <div className="field">
          <label className="field__label" htmlFor="nuevo-moneda">
            Moneda
          </label>
          <select id="nuevo-moneda" className="field__input" value={form.moneda} onChange={set('moneda')}>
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
        />
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {sending ? <Spinner /> : <Icon name="plus" />} Crear curso
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export default function Cursos() {
  const state = useApi((signal) => api.panel.cursos({ signal }), []);
  const [creando, setCreando] = useState(false);
  const [moviendo, setMoviendo] = useState(false);
  const [error, setError] = useState(null);
  const loading = LoadState({ state, label: 'Cargando los cursos…' });

  const mover = async (index, delta) => {
    const lista = state.data.cursos;
    const destino = index + delta;
    if (destino < 0 || destino >= lista.length) return;
    const nueva = lista.slice();
    [nueva[index], nueva[destino]] = [nueva[destino], nueva[index]];
    setMoviendo(true);
    setError(null);
    // Se muestra el cambio al instante y se confirma con la API (conservando los contadores).
    state.setData((d) => ({ ...d, cursos: nueva.map((c, i) => ({ ...c, orden: i + 1 })) }));
    try {
      const { cursos } = await api.panel.ordenarCursos(nueva.map((c) => c.id));
      const previos = new Map(lista.map((c) => [c.id, c]));
      state.setData((d) => ({ ...d, cursos: cursos.map((c) => ({ ...previos.get(c.id), ...c })) }));
      clearCatalogoCache();
    } catch (err) {
      setError(err.message);
      state.reload();
    } finally {
      setMoviendo(false);
    }
  };

  return (
    <>
      <PanelHead
        kicker="Administración"
        title="Cursos"
        actions={
          !creando ? (
            <button type="button" className="btn btn--primary" onClick={() => setCreando(true)}>
              <Icon name="plus" /> Nuevo curso
            </button>
          ) : null
        }
      >
        <p>
          Cada curso tiene sus módulos, su precio y sus días de acceso, y se compra por separado. En el sitio se muestran los cursos
          publicados en este orden.
        </p>
      </PanelHead>

      {creando ? <NuevoCurso onCancel={() => setCreando(false)} /> : null}
      {error ? (
        <Alert tone="danger" title="No pudimos cambiar el orden" className="mb">
          {error}
        </Alert>
      ) : null}

      {loading ?? (
        <>
          <MercadoPagoAviso mercadopago={state.data.mercadopago} />
          {state.data.cursos.length === 0 ? (
            <Alert tone="info" title="Todavía no hay cursos">
              Creá el primero con «Nuevo curso».
            </Alert>
          ) : (
            <ol className="admin-list" aria-label="Cursos">
              {state.data.cursos.map((c, i) => (
                <li key={c.id} className="admin-row">
                  <span className="admin-row__num">{c.orden}</span>
                  <div className="admin-row__body">
                    <Link className="admin-row__title" to={`/panel/cursos/${c.id}`}>
                      {c.titulo}
                    </Link>
                    <div className="admin-row__meta">
                      <span className={`tag ${c.publicado ? 'tag--green' : 'tag--muted'}`}>{c.publicado ? 'Publicado' : 'Borrador'}</span>
                      <PrecioTag curso={c} />
                      <span>
                        {c.modulos === 1 ? '1 módulo' : `${c.modulos} módulos`}
                        {c.modulos ? ` (${c.modulos_publicados} publicados)` : ''}
                      </span>
                      <span>{c.accesos_vigentes === 1 ? '1 alumno con acceso' : `${c.accesos_vigentes} alumnos con acceso`}</span>
                    </div>
                  </div>
                  <div className="admin-row__actions">
                    <button
                      type="button"
                      className="btn btn--icon btn--ghost"
                      onClick={() => mover(i, -1)}
                      disabled={moviendo || i === 0}
                      aria-label={`Subir «${c.titulo}»`}
                      title="Subir"
                    >
                      <Icon name="arrowUp" />
                    </button>
                    <button
                      type="button"
                      className="btn btn--icon btn--ghost"
                      onClick={() => mover(i, 1)}
                      disabled={moviendo || i === state.data.cursos.length - 1}
                      aria-label={`Bajar «${c.titulo}»`}
                      title="Bajar"
                    >
                      <Icon name="arrowDown" />
                    </button>
                    <Link className="btn btn--sm btn--outline" to={`/panel/modulos?curso=${c.id}`} aria-label={`Módulos de «${c.titulo}»`}>
                      <Icon name="layers" /> Módulos
                    </Link>
                    <Link className="btn btn--sm btn--outline" to={`/panel/cursos/${c.id}`} aria-label={`Editar «${c.titulo}»`}>
                      <Icon name="edit" /> Editar
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  );
}
