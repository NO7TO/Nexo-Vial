import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { Spinner } from '../../components/PageLoader.jsx';
import { formatDate, formatDateTime, ROL_LABEL } from '../../lib/format.js';
import { AccesoTag, ConfirmButton, LoadState, MODULO_ESTADO, PanelHead } from './shared.jsx';

/** Acceso a un curso (administradores): sumar días o quitarlo. Para pagos por transferencia, becas o cortesías. */
function AccesoCurso({ alumno, curso, acceso, onAcceso }) {
  const [dias, setDias] = useState(String(curso.dias_acceso ?? 90));
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const nDias = Number(dias);
  const diasValidos = Number.isInteger(nDias) && nDias >= 1 && nDias <= 3650;

  const cambiar = async (data, mensaje) => {
    setBusy(true);
    setAviso(null);
    setError(null);
    try {
      const { acceso: a } = await api.panel.actualizarUsuario(alumno.id, { acceso: { ...data, curso: curso.id } });
      onAcceso(a);
      setAviso(mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="manage manage--inline">
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="manage__row">
        <label className="field__label" htmlFor={`dias-${curso.id}`}>
          Días de acceso
        </label>
        <input
          id={`dias-${curso.id}`}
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
          onClick={() => cambiar({ accion: 'extender', dias: nDias }, `Sumamos ${nDias} días de acceso a «${curso.titulo}».`)}
        >
          {busy ? <Spinner /> : <Icon name="plus" />} Dar acceso
        </button>
        {acceso?.tiene_acceso && acceso.motivo === 'acceso_activo' ? (
          <ConfirmButton
            className="btn btn--sm btn--ghost btn--danger-ghost"
            confirmLabel="Sí, quitar el acceso"
            warning={`Deja de ver «${curso.titulo}» de inmediato. Su avance queda guardado.`}
            onConfirm={() => cambiar({ accion: 'quitar' }, `Quitamos el acceso a «${curso.titulo}».`)}
            disabled={busy}
          >
            Quitar acceso
          </ConfirmButton>
        ) : null}
      </div>
      <p className="muted">Si el acceso sigue vigente, los días se suman al vencimiento actual.</p>
    </div>
  );
}

/**
 * Enlace para que la persona elija una contraseña nueva (si se la olvidó o nunca tuvo una): se le manda
 * por email o se copia para mandárselo por WhatsApp. Vence en 24 horas y sirve una sola vez.
 */
function EnlaceContrasena({ usuario, emailHabilitado }) {
  const [busy, setBusy] = useState(null);
  const [enlace, setEnlace] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const campo = useRef(null);

  const pedir = async (enviar) => {
    setBusy(enviar ? 'email' : 'enlace');
    setAviso(null);
    setError(null);
    setCopiado(false);
    try {
      const r = await api.panel.enlaceContrasena(usuario.id, { enviar });
      if (enviar) {
        setEnlace(null);
        setAviso(`Le mandamos el enlace a ${r.email} (vence el ${formatDateTime(r.expira_en)}).`);
      } else {
        setEnlace(r);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace.url);
      setCopiado(true);
    } catch {
      // Sin permiso para el portapapeles: queda seleccionado para copiarlo con Ctrl+C.
      campo.current?.focus();
      campo.current?.select();
      setError('No pudimos copiarlo solo: quedó seleccionado, copialo con Ctrl+C (o mantené apretado en el celular).');
    }
  };

  return (
    <div className="manage manage--below">
      <h3>Contraseña</h3>
      <p className="muted">
        ¿No puede ingresar? Mandale un enlace para que elija una contraseña nueva: vence en 24 horas y sirve una sola vez. Si generás otro,
        el anterior deja de funcionar.
      </p>
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="manage__row">
        {emailHabilitado ? (
          <button type="button" className="btn btn--outline btn--sm" disabled={Boolean(busy)} onClick={() => pedir(true)}>
            {busy === 'email' ? <Spinner /> : <Icon name="mail" />} Enviar enlace por email
          </button>
        ) : null}
        <button type="button" className="btn btn--outline btn--sm" disabled={Boolean(busy)} onClick={() => pedir(false)}>
          {busy === 'enlace' ? <Spinner /> : <Icon name="link" />} {enlace ? 'Generar otro enlace' : 'Generar enlace'}
        </button>
      </div>
      {!emailHabilitado ? (
        <p className="muted">El envío por email no está configurado en el servidor: generá el enlace y mandáselo vos.</p>
      ) : null}
      {enlace ? (
        <div className="reset-link">
          <label className="field__label" htmlFor="enlace-contrasena">
            Enlace para {usuario.nombre}
          </label>
          <div className="reset-link__row">
            <input
              id="enlace-contrasena"
              ref={campo}
              className="field__input field__input--sm"
              value={enlace.url}
              readOnly
              onFocus={(e) => e.target.select()}
            />
            <button type="button" className="btn btn--primary btn--sm" onClick={copiar}>
              <Icon name={copiado ? 'check' : 'clipboard'} /> {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <p className="muted">
            Mandáselo solo a esa persona, por WhatsApp o por email (vence el {formatDateTime(enlace.expira_en)}): quien tenga el enlace
            puede cambiar la contraseña.
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Acciones de administración sobre un usuario: rol, estado de la cuenta y contraseña. */
function Gestion({ usuario, onUsuario, emailHabilitado }) {
  const { user } = useAuth();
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

  return (
    <section className="panel" aria-labelledby="gestion-title">
      <h2 id="gestion-title">Gestión (administrador)</h2>
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="manage-grid">
        <div className="manage">
          <h3>Rol</h3>
          <p className="muted">Instructores: gestionan módulos y ven el avance. Administradores: además cursos, usuarios y pagos.</p>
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
          <p className="muted">{usuario.activo ? 'La cuenta está activa.' : 'La cuenta está desactivada: no puede ver ningún curso.'}</p>
          {usuario.activo ? (
            <ConfirmButton
              className="btn btn--sm btn--ghost btn--danger-ghost"
              confirmLabel="Sí, desactivar"
              warning="No va a poder ver ningún curso hasta que la reactives."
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

      <EnlaceContrasena usuario={usuario} emailHabilitado={emailHabilitado} />
    </section>
  );
}

function TablaModulos({ modulos }) {
  if (modulos.length === 0) return <p className="muted">Este curso todavía no tiene módulos publicados.</p>;
  return (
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
                  {m.progreso.aprobado_en ? <small className="table__sub">Aprobado el {formatDate(m.progreso.aprobado_en)}</small> : null}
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
  );
}

/** Acceso y avance del alumno en un curso. */
function CursoDelAlumno({ item, alumno, gestionar, onAcceso }) {
  const { curso, acceso, modulos } = item;
  const aprobados = modulos.filter((m) => m.estado === 'aprobado').length;
  const conActividad = aprobados > 0 || modulos.some((m) => m.progreso.posicion_max || m.intentos.length);
  return (
    <section className="panel student-course" aria-labelledby={`curso-${curso.id}`}>
      <div className="student-course__head">
        <h2 id={`curso-${curso.id}`}>{curso.titulo}</h2>
        <AccesoTag acceso={acceso} />
        {!curso.publicado ? <span className="tag tag--muted">Curso en borrador</span> : null}
      </div>
      <p className="muted">
        {aprobados} de {modulos.length} módulos aprobados
        {acceso?.fecha_expiracion && alumno.rol === 'alumno'
          ? ` · ${acceso.tiene_acceso ? 'vence' : 'venció'} el ${formatDate(acceso.fecha_expiracion)}`
          : ''}
      </p>
      {gestionar && alumno.rol === 'alumno' && !curso.gratis ? (
        <AccesoCurso alumno={alumno} curso={curso} acceso={acceso} onAcceso={onAcceso} />
      ) : null}
      <details className="student-course__modules" open={conActividad}>
        <summary>Avance por módulo</summary>
        <TablaModulos modulos={modulos} />
      </details>
    </section>
  );
}

export default function Alumno() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const state = useApi((signal) => api.panel.alumno(id, { signal }), [id]);
  const loading = LoadState({ state, label: 'Cargando la ficha…' });
  if (loading) return loading;

  const { alumno, cursos } = state.data;
  const conAcceso = cursos.filter((c) => c.acceso?.motivo === 'acceso_activo').length;
  const actualizarAcceso = (cursoId) => (acceso) =>
    state.setData((d) => ({ ...d, cursos: d.cursos.map((c) => (c.curso.id === cursoId ? { ...c, acceso } : c)) }));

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
            <dt>Cuenta</dt>
            <dd>{alumno.activo ? 'Activa' : <span className="tag tag--muted">Desactivada</span>}</dd>
          </div>
          {alumno.rol === 'alumno' ? (
            <div>
              <dt>Cursos con acceso vigente</dt>
              <dd>{conAcceso}</dd>
            </div>
          ) : null}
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

      {isAdmin ? (
        <Gestion
          usuario={alumno}
          emailHabilitado={state.data.email_habilitado}
          onUsuario={(u) => state.setData((d) => ({ ...d, alumno: u }))}
        />
      ) : null}

      {cursos.length === 0 ? <Alert tone="info">Todavía no hay cursos publicados.</Alert> : null}
      {cursos.map((c) => (
        <CursoDelAlumno key={c.curso.id} item={c} alumno={alumno} gestionar={isAdmin} onAcceso={actualizarAcceso(c.curso.id)} />
      ))}
    </>
  );
}
