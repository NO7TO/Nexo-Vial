import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { formatDate, ROL_LABEL } from '../../lib/format.js';
import { LoadState, PanelHead, Pager, SearchBox } from './shared.jsx';

export default function Usuarios() {
  const [buscar, setBuscar] = useState('');
  const [rol, setRol] = useState('');
  const [pagina, setPagina] = useState(1);
  const state = useApi((signal) => api.panel.usuarios({ buscar, rol, pagina }, { signal }), [buscar, rol, pagina]);
  const loading = LoadState({ state, label: 'Cargando los usuarios…' });
  // Aviso que deja la ficha al eliminar una cuenta; se saca del historial para que no reaparezca al recargar.
  const location = useLocation();
  const navigate = useNavigate();
  const [aviso] = useState(() => location.state?.aviso ?? null);
  useEffect(() => {
    if (location.state?.aviso) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  return (
    <>
      <PanelHead kicker="Administración" title="Usuarios">
        <p>
          Todas las cuentas. Entrá a una para cambiar el rol, dar o quitar acceso a cada curso, desactivarla o eliminarla. Para que alguien
          sea administrador desde el primer ingreso, agregá su email a <code>ADMIN_EMAILS</code> en el servidor.
        </p>
      </PanelHead>
      {aviso ? (
        <Alert tone="success" className="mb">
          {aviso}
        </Alert>
      ) : null}
      <div className="toolbar">
        <SearchBox
          value={buscar}
          onChange={(v) => {
            setBuscar(v);
            setPagina(1);
          }}
          label="Buscar usuarios"
        />
        <label className="toolbar__select">
          <span className="sr-only">Filtrar por rol</span>
          <select
            className="field__input field__input--sm"
            value={rol}
            onChange={(e) => {
              setRol(e.target.value);
              setPagina(1);
            }}
          >
            <option value="">Todos los roles</option>
            {Object.entries(ROL_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {state.data ? <span className="muted">{state.data.total === 1 ? '1 usuario' : `${state.data.total} usuarios`}</span> : null}
      </div>
      {loading ??
        (state.data.usuarios.length === 0 ? (
          <Alert tone="info">No hay usuarios que coincidan con el filtro.</Alert>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table table--panel">
                <thead>
                  <tr>
                    <th scope="col">Usuario</th>
                    <th scope="col">Rol</th>
                    <th scope="col">Cursos vigentes</th>
                    <th scope="col">Alta</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.usuarios.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <Link to={`/panel/alumnos/${u.id}`} className="table__title">
                          {u.nombre}
                        </Link>
                        <small className="table__sub">{u.email}</small>
                      </td>
                      <td>
                        <span
                          className={`tag ${u.rol === 'admin' ? 'tag--teal' : u.rol === 'editor' ? 'tag--green' : u.rol === 'instructor' ? 'tag--amber' : ''}`}
                        >
                          {ROL_LABEL[u.rol]}
                        </span>
                      </td>
                      <td>
                        {u.rol !== 'alumno' ? (
                          <span className="tag tag--teal">Todos</span>
                        ) : u.cursos_vigentes ? (
                          <span className="tag tag--green">{u.cursos_vigentes}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                        {!u.activo ? <span className="tag tag--muted">Cuenta inactiva</span> : null}
                      </td>
                      <td>{formatDate(u.creado_en)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager pagina={state.data.pagina} paginas={state.data.paginas} onChange={setPagina} />
          </>
        ))}
    </>
  );
}
