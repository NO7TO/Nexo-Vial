import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { formatDate, formatDateTime, ROL_LABEL } from '../../lib/format.js';
import { AccesoTag, LoadState, MODULO_ESTADO, PanelHead } from './shared.jsx';
import { ConfirmButton } from './VideoManager.jsx';

/** Acciones de administración sobre un usuario: acceso, rol y estado de la cuenta. */
function Gestion({ usuario, onUsuario }) {
  const { user } = useAuth();
  const [dias, setDias] = useState('90');
  const [rol, setRol] = useState(usuario.rol);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const propio = user?.id === usuario.id;

  const cambiar = async (data, mensaje) => {
    setBusy(true);
    setAviso(null);
    setError(null);
    try {
      const { usuario: u } = await api.panel.actualizarUsuario(usuario.id, data);
      onUsuario(u);
      setRol(u.rol);
      setAviso(mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const nDias = Number(dias);
  const diasValidos = Number.isInteger(nDias) && nDias >= 1 && nDias <= 3650;

  return (
    <section className="panel" aria-labelledby="gestion-title">
      <h2 id="gestion-title">Gestión (administrador)</h2>
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="manage-grid">
        {usuario.rol === 'alumno' ? (
          <div className="manage">
            <h3>Acceso al curso</h3>
            <p className="muted">
              Para casos especiales (pago por transferencia, becas, cortesías). Los días se suman al vencimiento actual si sigue vigente.
            </p>
            <div className="manage__row">
              <label className="field__label" htmlFor="dias">
                Días
              </label>
              <input
                id="dias"
                className="field__input field__input--sm"
                type="number"
                min={1}
                max={3650}
                value={dias}
                onChange={(e) => setDias(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={busy || !diasValidos}
                onClick={() => cambiar({ acceso: { accion: 'extender', dias: nDias } }, `Sumamos ${nDias} días de acceso.`)}
              >
                {busy ? <Spinner /> : <Icon name="plus" />} Dar acceso
              </button>
            </div>
            {usuario.acceso?.tiene_acceso ? (
              <ConfirmButton
                className="btn btn--sm btn--ghost btn--danger-ghost"
                confirmLabel="Sí, quitar el acceso"
                warning="El alumno deja de ver los módulos de inmediato. Su avance queda guardado."
                onConfirm={() => cambiar({ acceso: { accion: 'quitar' } }, 'Quitamos el acceso.')}
                disabled={busy}
              >
                Quitar acceso
              </ConfirmButton>
            ) : null}
          </div>
        ) : null}

        <div className="manage">
          <h3>Rol</h3>
          <p className="muted">Instructores: gestionan módulos y ven el avance. Administradores: además usuarios, pagos y precio.</p>
          <div className="manage__row">
            <label className="sr-only" htmlFor="rol">
              Rol
            </label>
            <select
              id="rol"
              className="field__input field__input--sm"
              value={rol}
              onChange={(e) => setRol(e.target.value)}
              disabled={busy || propio}
            >
              {Object.entries(ROL_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              disabled={busy || propio || rol === usuario.rol}
              onClick={() => cambiar({ rol }, `Ahora es ${ROL_LABEL[rol].toLowerCase()}.`)}
            >
              Cambiar rol
            </button>
          </div>
          {propio ? <p className="muted">No podés cambiar tu propio rol.</p> : null}
        </div>

        <div className="manage">
          <h3>Cuenta</h3>
          <p className="muted">{usuario.activo ? 'La cuenta está activa.' : 'La cuenta está desactivada: no puede ver el curso.'}</p>
          {usuario.activo ? (
            <ConfirmButton
              className="btn btn--sm btn--ghost btn--danger-ghost"
              confirmLabel="Sí, desactivar"
              warning="No va a poder ver el curso hasta que la reactives."
              onConfirm={() => cambiar({ activo: false }, 'Desactivamos la cuenta.')}
              disabled={busy || propio}
            >
              Desactivar cuenta
            </ConfirmButton>
          ) : (
            <button
              type="button"
              className="btn btn--sm btn--outline"
              disabled={busy}
              onClick={() => cambiar({ activo: true }, 'Reactivamos la cuenta.')}
            >
              Reactivar cuenta
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Alumno() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const state = useApi((signal) => api.panel.alumno(id, { signal }), [id]);
  const loading = LoadState({ state, label: 'Cargando la ficha…' });
  if (loading) return loading;

  const { alumno, modulos } = state.data;
  const aprobados = modulos.filter((m) => m.estado === 'aprobado').length;

  return (
    <>
      <title>{`${alumno.nombre} · Panel · Nexo Vial`}</title>
      <nav className="module-crumbs" aria-label="Ubicación">
        <Link to="/panel/alumnos">
          <Icon name="arrowLeft" size={18} /> Alumnos
        </Link>
      </nav>
      <PanelHead kicker={ROL_LABEL[alumno.rol]} title={alumno.nombre}>
        <p>{alumno.email}</p>
      </PanelHead>

      <section className="panel" aria-labelledby="ficha-title">
        <h2 id="ficha-title" className="sr-only">
          Datos
        </h2>
        <dl className="facts">
          <div>
            <dt>Acceso</dt>
            <dd>
              <AccesoTag acceso={alumno.acceso} />
              {alumno.fecha_expiracion && alumno.rol === 'alumno' ? (
                <small className="table__sub">Vence el {formatDate(alumno.fecha_expiracion)}</small>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>Avance</dt>
            <dd>
              {aprobados} de {modulos.length} módulos aprobados
            </dd>
          </div>
          <div>
            <dt>Cuenta creada</dt>
            <dd>{formatDate(alumno.creado_en)}</dd>
          </div>
          <div>
            <dt>Último ingreso</dt>
            <dd>{alumno.ultimo_login ? formatDateTime(alumno.ultimo_login) : '—'}</dd>
          </div>
        </dl>
      </section>

      {isAdmin ? <Gestion usuario={alumno} onUsuario={(u) => state.setData((d) => ({ ...d, alumno: u }))} /> : null}

      <section className="panel" aria-labelledby="avance-title">
        <h2 id="avance-title">Avance por módulo</h2>
        {modulos.length === 0 ? (
          <p className="muted">No hay módulos publicados.</p>
        ) : (
          <div className="table-wrap">
            <table className="table table--panel">
              <thead>
                <tr>
                  <th scope="col">Módulo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Video</th>
                  <th scope="col">Intentos</th>
                  <th scope="col">Último resultado</th>
                </tr>
              </thead>
              <tbody>
                {modulos.map((m) => {
                  const e = MODULO_ESTADO[m.estado] ?? MODULO_ESTADO.disponible;
                  const ultimo = m.intentos[0];
                  return (
                    <tr key={m.id}>
                      <td>
                        <span className="table__title">
                          {m.orden}. {m.titulo}
                        </span>
                        {m.progreso.aprobado_en ? (
                          <small className="table__sub">Aprobado el {formatDate(m.progreso.aprobado_en)}</small>
                        ) : null}
                      </td>
                      <td>
                        <span className={`tag ${e.tag}`}>{e.label}</span>
                      </td>
                      <td>{m.progreso.video_visto ? 'Visto' : m.progreso.posicion_max ? 'A medias' : '—'}</td>
                      <td>{m.intentos.length || '—'}</td>
                      <td>
                        {ultimo ? (
                          <span title={formatDateTime(ultimo.fecha)}>
                            {ultimo.aciertos}/{ultimo.total}
                            {ultimo.aprobado ? ' · aprobó' : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
