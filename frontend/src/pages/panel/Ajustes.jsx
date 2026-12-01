import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { clearCursoCache } from '../../hooks/useCurso.js';
import { Alert } from '../../components/Alert.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { formatMoney } from '../../lib/format.js';
import { fieldErrors } from '../../lib/errors.js';
import { LoadState, PanelHead } from './shared.jsx';

const toForm = (a) => ({ titulo: a.titulo, precio: String(a.precio), moneda: a.moneda, dias_acceso: String(a.dias_acceso) });

export default function Ajustes() {
  const state = useApi((signal) => api.panel.ajustes({ signal }), []);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (state.data && !form) setForm(toForm(state.data.ajustes));
  }, [state.data, form]);

  const loading = LoadState({ state, label: 'Cargando los ajustes…' });
  if (loading || !form) return loading;

  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const mp = state.data.mercadopago;

  const guardar = async (e) => {
    e.preventDefault();
    const local = {};
    if (form.titulo.trim().length < 3) local.titulo = 'Escribí el nombre del curso.';
    const precio = Number(String(form.precio).replace(',', '.'));
    if (!Number.isFinite(precio) || precio < 0) local.precio = 'Ingresá un precio válido (0 o más).';
    const dias = Number(form.dias_acceso);
    if (!Number.isInteger(dias) || dias < 1 || dias > 3650) local.dias_acceso = 'Ingresá una cantidad de días entre 1 y 3650.';
    setErrors(local);
    if (Object.keys(local).length) return;

    setSaving(true);
    setAviso(null);
    setError(null);
    try {
      const { ajustes } = await api.panel.guardarAjustes({ titulo: form.titulo, precio, moneda: form.moneda, dias_acceso: dias });
      state.setData((d) => ({ ...d, ajustes }));
      setForm(toForm(ajustes));
      clearCursoCache();
      setAviso('Guardamos los ajustes. Los próximos pagos usan estos valores.');
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const precioNum = Number(String(form.precio).replace(',', '.'));

  return (
    <>
      <PanelHead kicker="Administración" title="Ajustes del curso">
        <p>Nombre, precio y duración del acceso que se compra con Mercado Pago. Los cambios no afectan a los pagos ya hechos.</p>
      </PanelHead>

      {!mp.habilitado ? (
        <Alert tone="warning" title="Mercado Pago sin configurar" className="mb">
          Hasta que cargues las credenciales en el servidor (ver docs/pagos.md), los alumnos ven un botón para escribirles en lugar del
          pago.
        </Alert>
      ) : mp.prueba ? (
        <Alert tone="warning" title="Mercado Pago en modo de prueba" className="mb">
          Los pagos no son reales. Cambiá a las credenciales de producción antes de vender.
        </Alert>
      ) : null}

      <form className="panel" onSubmit={guardar} noValidate>
        {aviso ? <Alert tone="success">{aviso}</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <FormField
          label="Nombre del curso"
          name="titulo"
          value={form.titulo}
          onChange={set('titulo')}
          error={errors.titulo}
          maxLength={120}
          hint="Aparece en el curso y en el detalle del pago."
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
            hint={precioNum > 0 ? `Se cobra ${formatMoney(precioNum, form.moneda)}.` : 'Con precio 0 no se muestra el botón de pago.'}
          />
          <div className="field">
            <label className="field__label" htmlFor="moneda">
              Moneda
            </label>
            <select id="moneda" className="field__input" value={form.moneda} onChange={set('moneda')}>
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
            hint="Desde el día del pago. Si renueva antes de vencer, se suman."
          />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? <Spinner /> : <Icon name="check" />} Guardar ajustes
          </button>
        </div>
      </form>
    </>
  );
}
