import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { AccessBanner } from '../components/AccessBanner.jsx';
import { Alert } from '../components/Alert.jsx';
import { FormField } from '../components/FormField.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/PageLoader.jsx';
import { formatDate } from '../lib/format.js';
import { fieldErrors } from '../lib/errors.js';
import '../styles/app.css';

const PROVEEDORES = { local: 'Email y contraseña', google: 'Google' };

export default function Account() {
  const { user, acceso, setUser, clearSession } = useAuth();
  const [nombre, setNombre] = useState(user?.nombre ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [errors, setErrors] = useState({});
  const [exporting, setExporting] = useState(false);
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
    try {
      const data = await api.exportAccount();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sacsevi-mis-datos.json';
      a.click();
      URL.revokeObjectURL(url);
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
      <title>Mi cuenta · SACSEVI</title>
      <div className="app-page">
        <div className="container narrow">
          <header className="page-head">
            <p className="kicker">Mi cuenta</p>
            <h1>Tus datos y tu acceso</h1>
          </header>

          <section className="panel" aria-labelledby="acceso-title">
            <h2 id="acceso-title">Acceso a los videos</h2>
            {acceso ? <AccessBanner acceso={acceso} /> : null}
            <dl className="facts">
              <div>
                <dt>Cuenta creada</dt>
                <dd>{user?.creado_en ? formatDate(user.creado_en) : '—'}</dd>
              </div>
              <div>
                <dt>Vencimiento del acceso</dt>
                <dd>{user?.fecha_expiracion ? formatDate(user.fecha_expiracion) : '—'}</dd>
              </div>
              <div>
                <dt>Forma de ingreso</dt>
                <dd>{(user?.proveedores ?? []).map((p) => PROVEEDORES[p] ?? p).join(' y ') || '—'}</dd>
              </div>
            </dl>
          </section>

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
              Podés descargar una copia de tus datos personales en formato JSON. Más información en la{' '}
              <Link to="/privacidad">Política de privacidad</Link>.
            </p>
            <button type="button" className="btn btn--outline" onClick={exportData} disabled={exporting}>
              {exporting ? <Spinner /> : <Icon name="download" />} Descargar mis datos
            </button>
          </section>

          <section className="panel panel--danger" aria-labelledby="eliminar-title">
            <h2 id="eliminar-title">Eliminar mi cuenta</h2>
            <p>Se borran tu cuenta y tus datos de forma permanente y perdés el acceso a los videos. Esta acción no se puede deshacer.</p>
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
