import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { formatDate } from '../../lib/format.js';
import { AccesoTag, LoadState, PanelHead, Pager, SearchBox } from './shared.jsx';

export default function Alumnos() {
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const state = useApi((signal) => api.panel.alumnos({ buscar, pagina }, { signal }), [buscar, pagina]);
  const loading = LoadState({ state, label: 'Cargando los alumnos…' });

  return (
    <>
      <PanelHead kicker="Panel" title="Alumnos">
        <p>Avance de cada alumno en el curso. Entrá a la ficha para ver el detalle por módulo y los intentos de las evaluaciones.</p>
      </PanelHead>
      <div className="toolbar">
        <SearchBox
          value={buscar}
          onChange={(v) => {
            setBuscar(v);
            setPagina(1);
          }}
          label="Buscar alumnos"
        />
        {state.data ? <span className="muted">{state.data.total === 1 ? '1 alumno' : `${state.data.total} alumnos`}</span> : null}
      </div>
      {loading ??
        (state.data.alumnos.length === 0 ? (
          <Alert tone="info">{buscar ? 'No hay alumnos que coincidan con la búsqueda.' : 'Todavía no hay alumnos registrados.'}</Alert>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table table--panel">
                <thead>
                  <tr>
                    <th scope="col">Alumno</th>
                    <th scope="col">Acceso</th>
                    <th scope="col">Avance</th>
                    <th scope="col">Última actividad</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.alumnos.map((a) => {
                    const total = state.data.modulos_publicados;
                    const pct = total ? Math.round((a.avance.aprobados / total) * 100) : 0;
                    return (
                      <tr key={a.id}>
                        <td>
                          <Link to={`/panel/alumnos/${a.id}`} className="table__title">
                            {a.nombre}
                          </Link>
                          <small className="table__sub">{a.email}</small>
                        </td>
                        <td>
                          <AccesoTag acceso={a.acceso} />
                        </td>
                        <td>
                          <div className="mini-progress" title={`${pct} %`}>
                            <div
                              className="progress progress--sm"
                              role="progressbar"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={pct}
                              aria-label={`Avance de ${a.nombre}`}
                            >
                              <div className="progress__bar" style={{ width: `${pct}%` }} />
                            </div>
                            <span>
                              {a.avance.aprobados}/{total}
                            </span>
                          </div>
                        </td>
                        <td>{a.avance.ultima_actividad ? formatDate(a.avance.ultima_actividad) : <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager pagina={state.data.pagina} paginas={state.data.paginas} onChange={setPagina} />
          </>
        ))}
    </>
  );
}
