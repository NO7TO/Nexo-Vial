import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader } from '../../components/PageLoader.jsx';
import { formatDate } from '../../lib/format.js';
import { EstadoAcceso, EstadoCuenta, ErrorCarga, cursosParaAnotar, plural, precioPorAlumno } from './shared.jsx';
import '../../styles/app.css';
import '../../styles/instructor.css';

function Cupos({ cursos }) {
  if (!cursos.length) {
    return <p className="muted">Todavía no hay cursos disponibles para anotar alumnos.</p>;
  }
  return (
    <ul className="cupos-grid">
      {cursos.map((c) => (
        <li key={c.id} className="cupo-card">
          <h3>{c.titulo}</h3>
          {c.gratis ? (
            <p className="cupo-card__num">Curso gratis</p>
          ) : (
            <p className="cupo-card__num">
              <strong>{c.cupos_disponibles}</strong> {c.cupos_disponibles === 1 ? 'cupo disponible' : 'cupos disponibles'}
            </p>
          )}
          <p className="muted">
            {c.gratis ? 'Anotá a tus alumnos sin costo.' : `${plural(c.cupos_asignados, 'usado', 'usados')} · ${precioPorAlumno(c)}`}
          </p>
          <div className="cupo-card__actions">
            <Link
              to={`/instructor/anotar?curso=${c.slug}`}
              className="btn btn--sm btn--primary"
              aria-label={`Anotar alumnos en «${c.titulo}»`}
            >
              <Icon name="plus" /> Anotar
            </Link>
            {!c.gratis ? (
              <Link
                to={`/instructor/cupos?curso=${c.slug}`}
                className="btn btn--sm btn--outline"
                aria-label={`Comprar cupos de «${c.titulo}»`}
              >
                Comprar cupos
              </Link>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function TablaAlumnos({ alumnos }) {
  return (
    <div className="table-wrap">
      <table className="table table--apilada">
        <thead>
          <tr>
            <th scope="col">Alumno</th>
            <th scope="col">Cursos y avance</th>
            <th scope="col">Cuenta</th>
          </tr>
        </thead>
        <tbody>
          {alumnos.map((a) => (
            <tr key={a.id}>
              <td>
                <Link to={`/instructor/alumnos/${a.id}`} className="table__title">
                  {a.nombre}
                </Link>
                <small className="table__sub">{a.email}</small>
              </td>
              <td>
                <ul className="alumno-cursos">
                  {a.cursos.map((c) => {
                    const pct = c.total ? Math.round((c.aprobados / c.total) * 100) : 0;
                    return (
                      <li key={c.id}>
                        <span className="alumno-cursos__head">
                          {c.titulo} <EstadoAcceso acceso={c.acceso} />
                        </span>
                        {c.total ? (
                          <span className="alumno-cursos__avance">
                            <span
                              className="progress progress--sm"
                              role="progressbar"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={pct}
                              aria-label={`Avance de ${a.nombre} en «${c.titulo}»`}
                            >
                              <span className="progress__bar" style={{ width: `${pct}%` }} />
                            </span>
                            {c.aprobados}/{c.total}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </td>
              <td>
                <EstadoCuenta alumno={a} />
                {a.ultimo_login ? <small className="table__sub">Último ingreso: {formatDate(a.ultimo_login)}</small> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** /instructor: cupos por curso, alumnos anotados con su avance y pagos en proceso. */
export default function MisAlumnos() {
  const state = useApi((signal) => api.instructor.resumen({ signal }), []);
  const [buscar, setBuscar] = useState('');

  if (state.status === 'loading') return <PageLoader label="Cargando tus alumnos…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    return (
      <div className="app-page">
        <div className="container">
          <ErrorCarga state={state} title="No pudimos cargar tus alumnos" />
        </div>
      </div>
    );
  }

  const { cursos, alumnos, pagos_en_curso: enCurso, email_habilitado: emailHabilitado } = state.data;
  const disponibles = cursosParaAnotar(cursos);
  const q = buscar.trim().toLowerCase();
  const filtrados = q ? alumnos.filter((a) => `${a.nombre} ${a.email}`.toLowerCase().includes(q)) : alumnos;
  const pendientes = alumnos.filter((a) => a.pendiente_activacion).length;

  return (
    <>
      <title>Mis alumnos · Nexo Vial</title>
      <div className="app-page">
        <div className="container">
          <header className="page-head instructor-head">
            <div>
              <p className="kicker">Instructor</p>
              <h1>Mis alumnos</h1>
              <p className="muted">Anotá a tus alumnos en los cursos de Nexo Vial y seguí su avance.</p>
            </div>
            <div className="instructor-head__actions">
              <Link className="btn btn--primary" to="/instructor/anotar">
                <Icon name="plus" /> Anotar alumnos
              </Link>
              <Link className="btn btn--outline" to="/instructor/cupos">
                <Icon name="card" /> Comprar cupos
              </Link>
            </div>
          </header>

          {enCurso.length ? (
            <Alert tone="info" title="Pagos en proceso" className="mb">
              <p>Cuando Mercado Pago los apruebe, los cupos se habilitan y los alumnos quedan anotados solos.</p>
              <ul className="lista-simple">
                {enCurso.map((p) => (
                  <li key={p.id}>
                    {p.curso}: {plural(p.cantidad, 'acceso', 'accesos')}
                    {p.alumnos.length ? ` para ${p.alumnos.join(', ')}` : ''} · {formatDate(p.creado_en)}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
          {!emailHabilitado && pendientes ? (
            <Alert tone="info" className="mb">
              Por ahora el sitio no manda emails: entrá a cada alumno con la invitación pendiente, copiá su enlace y mandáselo por WhatsApp
              o por email.
            </Alert>
          ) : null}

          <section className="instructor-section" aria-labelledby="cupos-title">
            <h2 id="cupos-title">Tus cupos</h2>
            <p className="muted">
              Cada alumno que anotás en un curso usa un cupo y tiene acceso desde ese momento por los días del curso. Los cupos no vencen.
            </p>
            <Cupos cursos={disponibles} />
          </section>

          <section className="panel" aria-labelledby="alumnos-title">
            <div className="instructor-section__head">
              <h2 id="alumnos-title">Alumnos ({alumnos.length})</h2>
              {alumnos.length > 5 ? (
                <div className="instructor-search">
                  <label className="sr-only" htmlFor="buscar-alumno">
                    Buscar alumno
                  </label>
                  <input
                    id="buscar-alumno"
                    className="field__input field__input--sm"
                    type="search"
                    placeholder="Buscar por nombre o email"
                    value={buscar}
                    onChange={(e) => setBuscar(e.target.value)}
                  />
                </div>
              ) : null}
            </div>
            {alumnos.length === 0 ? (
              <div className="empty-state">
                <p className="muted">Todavía no anotaste alumnos. Cargá su nombre y su email: les llega una invitación para empezar.</p>
                <Link className="btn btn--primary btn--sm" to="/instructor/anotar">
                  <Icon name="plus" /> Anotar al primero
                </Link>
              </div>
            ) : filtrados.length === 0 ? (
              <p className="muted">Ningún alumno coincide con «{buscar}».</p>
            ) : (
              <TablaAlumnos alumnos={filtrados} />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
