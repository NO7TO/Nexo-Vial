import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCurso } from '../hooks/useCurso.js';
import { AccessCard } from '../components/AccessCard.jsx';
import { Alert } from '../components/Alert.jsx';
import { FormField } from '../components/FormField.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/PageLoader.jsx';
import { formatDate, formatMoney, PAGO_ESTADO, ROL_LABEL } from '../lib/format.js';
import { fieldErrors } from '../lib/errors.js';
import '../styles/app.css';

const PROVEEDORES = { local: 'Email y contraseña', google: 'Google' };

function Pagos() {
  const [state, setState] = useState({ status: 'loading', pagos: [], error: null });
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .misPagos({ signal: ctrl.signal })
      .then(({ pagos }) => setState({ status: 'ready', pagos, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ status: 'error', pagos: [], error });
      });
    return () => ctrl.abort();
  }, []);

  if (state.status === 'loading') return <p className="muted">Cargando tus pagos…</p>;
  if (state.status === 'error') return <Alert tone="danger">{state.error.message}</Alert>;
  if (!state.pagos.length) return <p className="muted">Todavía no hiciste ningún pago.</p>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Concepto</th>
            <th scope="col">Importe</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {state.pagos.map((p) => {
            const e = PAGO_ESTADO[p.estado] ?? { label: p.estado, tag: '' };
            return (
              <tr key={p.id}>
                <td>{formatDate(p.creado_en)}</td>
                <td>
                  {p.concepto}
                  {p.estado === 'aprobado' && p.acceso_hasta ? (
                    <small className="table__sub">Acceso hasta el {formatDate(p.acceso_hasta)}</small>
                  ) : null}
                </td>
                <td>{formatMoney(p.monto, p.moneda)}</td>
                <td>
                  <span className={`tag ${e.tag}`}>{e.label}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Account() {
  const { user, acceso, isStaff, setUser, clearSession } = useAuth();
  const curso = useCurso().data?.curso;
  const [nombre, setNombre] = useState(user?.nombre ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [errors, setErrors] = useState({});
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaved(null);
    try {
      const { user: updated } = await api.updateAccount({ nombre });
      setUser(updated);
      setErrors({});
      setSaved('Guardamos tus datos.');
    } catch (err) {
      setErrors(fieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const data = await api.exportAccount();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nexovial-mis-datos.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const remove = async (e) => {
    e.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteAccount();
      // RequireAuth lleva a la landing con el aviso de cuenta eliminada.
      clearSession('eliminada');
    } catch (err) {
      setDeleteError(err.message);
      setDeleting(false);
    }
  };

  return (
    <>
      <title>Mi cuenta · Nexo Vial</title>
      <div className="app-page">
        <div className="container narrow">
          <header className="page-head">
            <p className="kicker">Mi cuenta</p>
            <h1>Tus datos y tu acceso</h1>
          </header>

          <section className="panel" aria-labelledby="acceso-title">
            <h2 id="acceso-title">Acceso al curso</h2>
            {acceso ? <AccessCard acceso={acceso} curso={curso} /> : null}
            <dl className="facts">
              <div>
                <dt>Tipo de cuenta</dt>
                <dd>{ROL_LABEL[user?.rol] ?? '—'}</dd>
              </div>
              <div>
                <dt>Cuenta creada</dt>
                <dd>{user?.creado_en ? formatDate(user.creado_en) : '—'}</dd>
              </div>
              {!isStaff ? (
                <div>
                  <dt>Vencimiento del acceso</dt>
                  <dd>{user?.fecha_expiracion ? formatDate(user.fecha_expiracion) : 'Sin compra'}</dd>
                </div>
              ) : null}
              <div>
                <dt>Forma de ingreso</dt>
                <dd>{(user?.proveedores ?? []).map((p) => PROVEEDORES[p] ?? p).join(' y ') || '—'}</dd>
              </div>
            </dl>
          </section>

          {!isStaff ? (
            <section className="panel" aria-labelledby="pagos-title">
              <h2 id="pagos-title">Mis pagos</h2>
              <Pagos />
            </section>
          ) : null}

          <section className="panel" aria-labelledby="datos-title">
            <h2 id="datos-title">Datos personales</h2>
            {saved ? <Alert tone="success">{saved}</Alert> : null}
            <form onSubmit={save} className="form form--inline">
              <FormField
                label="Nombre y apellido"
                name="nombre"
                autoComplete="name"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                error={errors.nombre}
              />
              <FormField
                label="Email"
                name="email"
                type="email"
                value={user?.email ?? ''}
                readOnly
                hint="El email no se puede cambiar desde acá."
              />
              <button type="submit" className="btn btn--primary" disabled={saving || nombre.trim() === user?.nombre}>
                {saving ? <Spinner /> : null} Guardar cambios
              </button>
            </form>
          </section>

          <section className="panel" aria-labelledby="privacidad-title">
            <h2 id="privacidad-title">Privacidad</h2>
            <p>
              Podés descargar una copia de tus datos (cuenta, avance en el curso y pagos) en formato JSON. Más información en la{' '}
              <Link to="/privacidad">Política de privacidad</Link>.
            </p>
            {exportError ? <Alert tone="danger">{exportError}</Alert> : null}
            <button type="button" className="btn btn--outline" onClick={exportData} disabled={exporting}>
              {exporting ? <Spinner /> : <Icon name="download" />} Descargar mis datos
            </button>
          </section>

          <section className="panel panel--danger" aria-labelledby="eliminar-title">
            <h2 id="eliminar-title">Eliminar mi cuenta</h2>
            <p>
              Se borran tu cuenta, tu avance en el curso y tus datos personales de forma permanente, y perdés el acceso al curso aunque esté
              vigente. Los registros de pago se conservan sin tus datos personales, por obligaciones contables. Esta acción no se puede
              deshacer.
            </p>
            {deleteError ? <Alert tone="danger">{deleteError}</Alert> : null}
            <form onSubmit={remove} className="form form--inline">
              <FormField
                label="Para confirmar, escribí ELIMINAR"
                name="confirmacion"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                autoComplete="off"
              />
              <button type="submit" className="btn btn--danger" disabled={confirmText !== 'ELIMINAR' || deleting}>
                {deleting ? <Spinner /> : <Icon name="trash" />} Eliminar mi cuenta
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
