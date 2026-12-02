import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { EnlaceCopiable } from '../../components/EnlaceCopiable.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Icon } from '../../components/Icon.jsx';
import { PageLoader, Spinner } from '../../components/PageLoader.jsx';
import { formatDate, formatDateTime } from '../../lib/format.js';
import { fieldErrors } from '../../lib/errors.js';
import { MODULO_ESTADO } from '../panel/shared.jsx';
import { EstadoAcceso, EstadoCuenta, ErrorCarga } from './shared.jsx';
import '../../styles/app.css';
import '../../styles/panel.css';
import '../../styles/instructor.css';

/** Invitación de un alumno que todavía no activó su cuenta: reenviarla, copiar el enlace o corregir el email. */
function Invitacion({ alumno, emailHabilitado, onAlumno }) {
  const [busy, setBusy] = useState(null);
  const [enlace, setEnlace] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({ nombre: alumno.nombre, email: alumno.email });
  const [errores, setErrores] = useState({});

  const pedir = async (enviar) => {
    setBusy(enviar ? 'email' : 'enlace');
    setAviso(null);
    setError(null);
    try {
      const r = await api.instructor.invitacion(alumno.id, { enviar });
      if (enviar) {
        setEnlace(null);
        setAviso(`Le mandamos la invitación a ${r.email} (vence el ${formatDateTime(r.expira_en)}).`);
      } else {
        setEnlace(r);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    setBusy('guardar');
    setAviso(null);
    setError(null);
    try {
      const r = await api.instructor.corregirAlumno(alumno.id, { nombre: form.nombre.trim(), email: form.email.trim() });
      onAlumno(r.alumno);
      setEditando(false);
      setEnlace(null);
      setErrores({});
      setAviso(r.email_enviado ? `Guardamos los cambios y le mandamos la invitación a ${r.alumno.email}.` : 'Guardamos los cambios.');
    } catch (err) {
      const campos = fieldErrors(err);
      setErrores(campos);
      if (!Object.keys(campos).length) setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel" aria-labelledby="invitacion-title">
      <h2 id="invitacion-title">Invitación pendiente</h2>
      <p>
        Todavía no activó su cuenta: tiene que abrir el enlace de la invitación y elegir su contraseña (o entrar con Google con ese email).
        La invitación vence a los 7 días; si generás una nueva, la anterior deja de funcionar.
      </p>
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="manage__row">
        {emailHabilitado ? (
          <button type="button" className="btn btn--outline btn--sm" disabled={Boolean(busy)} onClick={() => pedir(true)}>
            {busy === 'email' ? <Spinner /> : <Icon name="mail" />} Reenviar invitación por email
          </button>
        ) : null}
        <button type="button" className="btn btn--outline btn--sm" disabled={Boolean(busy)} onClick={() => pedir(false)}>
          {busy === 'enlace' ? <Spinner /> : <Icon name="link" />} {enlace ? 'Generar otro enlace' : 'Copiar enlace de invitación'}
        </button>
        {!editando ? (
          <button type="button" className="btn btn--ghost btn--sm" disabled={Boolean(busy)} onClick={() => setEditando(true)}>
            <Icon name="edit" /> Corregir nombre o email
          </button>
        ) : null}
      </div>
      {enlace ? (
        <EnlaceCopiable id="enlace-invitacion" label={`Invitación para ${alumno.nombre}`} url={enlace.url}>
          <p className="muted">
            Mandásela por WhatsApp o por email (vence el {formatDateTime(enlace.expira_en)}). Es personal: quien la tenga puede activar la
            cuenta.
          </p>
        </EnlaceCopiable>
      ) : null}
      {editando ? (
        <form className="form form--inline mt" onSubmit={guardar} noValidate>
          <FormField
            label="Nombre y apellido"
            name="nombre"
            value={form.nombre}
            onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
            error={errores.nombre}
          />
          <FormField
            label="Email"
            name="email"
            type="email"
            inputMode="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            error={errores.email}
            hint={emailHabilitado ? 'Si lo cambiás, le mandamos la invitación al email nuevo.' : undefined}
          />
          <div className="manage__row">
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy === 'guardar'}>
              {busy === 'guardar' ? <Spinner /> : null} Guardar
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditando(false)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function CursoDelAlumno({ item, alumno }) {
  const { curso, acceso, resumen, modulos } = item;
  return (
    <section className="panel student-course" aria-labelledby={`curso-${curso.id}`}>
      <div className="student-course__head">
        <h2 id={`curso-${curso.id}`}>{curso.titulo}</h2>
        <EstadoAcceso acceso={acceso} />
      </div>
      <div className="alumno-cursos__avance alumno-cursos__avance--ancho">
        <span
          className="progress progress--sm"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={resumen.porcentaje}
          aria-label={`Avance en «${curso.titulo}»`}
        >
          <span className="progress__bar" style={{ width: `${resumen.porcentaje}%` }} />
        </span>
        {resumen.aprobados} de {resumen.total} {resumen.total === 1 ? 'módulo aprobado' : 'módulos aprobados'}
      </div>
      {acceso.motivo === 'acceso_expirado' || (acceso.motivo === 'acceso_activo' && acceso.dias_restantes <= 15) ? (
        <p className="mt">
          <Link
            className="btn btn--outline btn--sm"
            to={`/instructor/anotar?curso=${curso.slug}`}
            state={{ alumnos: [{ nombre: alumno.nombre, email: alumno.email }] }}
          >
            <Icon name="refresh" /> Renovar su acceso
          </Link>
        </p>
      ) : null}
      {modulos.length === 0 ? (
        <p className="muted">Este curso todavía no tiene módulos publicados.</p>
      ) : (
        <details className="student-course__modules" open={resumen.aprobados > 0}>
          <summary>Avance por módulo</summary>
          <div className="table-wrap">
            <table className="table table--panel">
              <thead>
                <tr>
                  <th scope="col">Módulo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Último resultado</th>
                </tr>
              </thead>
              <tbody>
                {modulos.map((m) => {
                  const e = MODULO_ESTADO[m.estado] ?? MODULO_ESTADO.disponible;
                  const ultimo = m.progreso.ultimo_intento;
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
        </details>
      )}
    </section>
  );
}

/** /instructor/alumnos/:id: avance del alumno en los cursos en los que lo anotó este instructor. */
export default function AlumnoInstructor() {
  const { id } = useParams();
  const state = useApi((signal) => api.instructor.alumno(id, { signal }), [id]);

  if (state.status === 'loading') return <PageLoader label="Cargando al alumno…" fullHeight />;
  if (state.status === 'error' && !state.data) {
    return (
      <div className="app-page">
        <div className="container narrow">
          <ErrorCarga state={state} title="No pudimos cargar al alumno" />
          <p className="mt">
            <Link to="/instructor">Volver a mis alumnos</Link>
          </p>
        </div>
      </div>
    );
  }

  const { alumno, cursos, email_habilitado: emailHabilitado } = state.data;
  return (
    <>
      <title>{`${alumno.nombre} · Mis alumnos · Nexo Vial`}</title>
      <div className="app-page">
        <div className="container narrow">
          <nav className="module-crumbs" aria-label="Ubicación">
            <Link to="/instructor">
              <Icon name="arrowLeft" size={18} /> Mis alumnos
            </Link>
          </nav>
          <header className="page-head">
            <p className="kicker">Alumno</p>
            <h1>{alumno.nombre}</h1>
            <p className="muted">{alumno.email}</p>
          </header>

          <section className="panel" aria-labelledby="cuenta-title">
            <h2 id="cuenta-title" className="sr-only">
              Cuenta
            </h2>
            <dl className="facts">
              <div>
                <dt>Cuenta</dt>
                <dd>
                  <EstadoCuenta alumno={alumno} />
                </dd>
              </div>
              <div>
                <dt>Último ingreso</dt>
                <dd>{alumno.ultimo_login ? formatDateTime(alumno.ultimo_login) : '—'}</dd>
              </div>
            </dl>
          </section>

          {alumno.pendiente_activacion ? (
            <Invitacion
              alumno={alumno}
              emailHabilitado={emailHabilitado}
              onAlumno={(a) => state.setData((d) => ({ ...d, alumno: { ...d.alumno, ...a } }))}
            />
          ) : null}

          {cursos.map((c) => (
            <CursoDelAlumno key={c.curso.id} item={c} alumno={alumno} />
          ))}
        </div>
      </div>
    </>
  );
}
