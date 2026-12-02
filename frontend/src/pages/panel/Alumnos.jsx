import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { formatDate } from '../../lib/format.js';
import { AccesoTag, CursoSelect, LoadState, PanelHead, Pager, SearchBox } from './shared.jsx';

export default function Alumnos() {
  const [params, setParams] = useSearchParams();
  const cursoId = params.get('curso') ?? undefined;
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [todos, setTodos] = useState(false);
  const state = useApi(
    (signal) => api.panel.alumnos({ curso: cursoId, buscar, pagina, todos: todos ? 1 : undefined }, { signal }),
    [cursoId, buscar, pagina, todos],
  );
  const loading = LoadState({ state, label: 'Cargando los alumnos…' });
  const curso = state.data?.curso ?? null;

  return (
    <>
      <PanelHead kicker="Panel" title="Alumnos">
        <p>
          Acceso y avance de los alumnos en cada curso. Entrá a la ficha para ver el detalle por módulo, los intentos de las evaluaciones y
          sus otros cursos.
        </p>
      </PanelHead>
      <div className="toolbar">
        <CursoSelect
          cursos={state.data?.cursos}
          value={curso?.id}
          onChange={(id) => {
            setPagina(1);
            setParams({ curso: id });
          }}
        />
        <SearchBox
          value={buscar}
          onChange={(v) => {
            setBuscar(v);
            setPagina(1);
          }}
          label="Buscar alumnos"
        />
        <label className="check toolbar__check">
          <input
            type="checkbox"
            checked={todos}
            onChange={(e) => {
              setTodos(e.target.checked);
              setPagina(1);
            }}
          />
          <span>Incluir a los que no tienen este curso</span>
        </label>
        {state.data ? <span className="muted">{state.data.total === 1 ? '1 alumno' : `${state.data.total} alumnos`}</span> : null}
      </div>
      {loading ??
        (!curso ? (
          <Alert tone="info">Todavía no hay cursos.</Alert>
        ) : state.data.alumnos.length === 0 ? (
          <Alert tone="info">
            {buscar
              ? 'No hay alumnos que coincidan con la búsqueda.'
              : todos
                ? 'Todavía no hay alumnos registrados.'
                : `Nadie tiene acceso a «${curso.titulo}» todavía. Marcá «Incluir a los que no tienen este curso» para ver a todos los alumnos.`}
          </Alert>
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
