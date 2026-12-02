import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/Alert.jsx';
import { Icon } from '../../components/Icon.jsx';
import { formatMoney } from '../../lib/format.js';
import { LoadState, PanelHead } from './shared.jsx';

function Stat({ icon, label, value, sub, to }) {
  const body = (
    <>
      <Icon name={icon} size={22} className="stat__icon" />
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
      {sub ? <span className="stat__sub">{sub}</span> : null}
    </>
  );
  return to ? (
    <Link className="stat stat--link" to={to}>
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

export default function Resumen() {
  const { user, isAdmin } = useAuth();
  const state = useApi((signal) => api.panel.resumen({ signal }), []);
  const loading = LoadState({ state, label: 'Cargando el resumen…' });

  return (
    <>
      <PanelHead kicker="Panel" title={`Hola, ${user?.nombre?.split(' ')[0] ?? ''}`}>
        <p>
          Desde acá gestionás los módulos de cada curso, seguís el avance de los alumnos
          {isAdmin ? ' y administrás los cursos, los usuarios y los pagos' : ''}.
        </p>
      </PanelHead>
      {loading ?? (
        <>
          <div className="stats">
            <Stat
              icon="graduation"
              label="Cursos publicados"
              value={`${state.data.resumen.cursos_publicados} / ${state.data.resumen.cursos}`}
              to={isAdmin ? '/panel/cursos' : undefined}
            />
            <Stat
              icon="layers"
              label="Módulos publicados"
              value={`${state.data.resumen.publicados} / ${state.data.resumen.modulos}`}
              to="/panel/modulos"
            />
            <Stat icon="users" label="Alumnos registrados" value={state.data.resumen.alumnos} to="/panel/alumnos" />
            <Stat icon="checkCircle" label="Accesos vigentes" value={state.data.resumen.accesos_vigentes} sub="sumando todos los cursos" />
            <Stat icon="award" label="Módulos aprobados" value={state.data.resumen.aprobaciones_30_dias} sub="últimos 30 días" />
            {state.data.resumen.pagos_30_dias ? (
              <Stat
                icon="card"
                label="Pagos aprobados"
                value={state.data.resumen.pagos_30_dias.cantidad}
                sub={
                  Object.entries(state.data.resumen.pagos_30_dias.ingresos)
                    .map(([moneda, monto]) => formatMoney(monto, moneda))
                    .join(' · ') || 'últimos 30 días'
                }
                to="/panel/pagos"
              />
            ) : null}
          </div>

          <section className="panel" aria-labelledby="integraciones-title">
            <h2 id="integraciones-title">Integraciones</h2>
            <ul className="integrations">
              <li>
                <span className={`dot ${state.data.integraciones.bunny ? 'dot--ok' : 'dot--off'}`} aria-hidden="true" />
                <div>
                  <strong>Bunny Stream (videos)</strong>
                  <p>
                    {state.data.integraciones.bunny
                      ? 'Configurado: podés subir los videos desde cada módulo.'
                      : 'Sin configurar: faltan las claves de Bunny Stream en el servidor (ver docs/videos.md). Hasta entonces solo funcionan los videos de ejemplo.'}
                  </p>
                </div>
              </li>
              <li>
                <span
                  className={`dot ${state.data.integraciones.mercadopago ? (state.data.integraciones.mercadopago_prueba ? 'dot--warn' : 'dot--ok') : 'dot--off'}`}
                  aria-hidden="true"
                />
                <div>
                  <strong>Mercado Pago (cobros)</strong>
                  <p>
                    {!state.data.integraciones.mercadopago
                      ? 'Sin configurar: faltan las credenciales de Mercado Pago en el servidor (ver docs/pagos.md). Los alumnos ven un botón para escribirles.'
                      : state.data.integraciones.mercadopago_prueba
                        ? 'En modo de prueba: los pagos no son reales. Cambiá a las credenciales de producción antes de vender.'
                        : 'Configurado con credenciales de producción.'}
                  </p>
                </div>
              </li>
              <li>
                <span className={`dot ${state.data.integraciones.email ? 'dot--ok' : 'dot--off'}`} aria-hidden="true" />
                <div>
                  <strong>Email (contraseñas e invitaciones)</strong>
                  <p>
                    {state.data.integraciones.email
                      ? 'Configurado: se mandan los enlaces de «¿Olvidaste tu contraseña?» y las invitaciones a los alumnos que anotan los instructores.'
                      : 'Sin configurar: faltan los datos del correo (SMTP) en el servidor (ver docs/despliegue.md). Mientras tanto, los enlaces se generan en el panel (o en Mis alumnos, los instructores) y se mandan a mano.'}
                  </p>
                </div>
              </li>
            </ul>
          </section>

          {state.data.resumen.cursos === 0 ? (
            <Alert
              tone="info"
              title="Todavía no hay cursos"
              action={
                isAdmin ? (
                  <Link className="btn btn--sm btn--primary" to="/panel/cursos">
                    Crear el primero
                  </Link>
                ) : null
              }
            >
              Cada curso tiene sus módulos, su precio y sus días de acceso.
            </Alert>
          ) : state.data.resumen.modulos === 0 ? (
            <Alert
              tone="info"
              title="Todavía no hay módulos"
              action={
                <Link className="btn btn--sm btn--primary" to="/panel/modulos">
                  Crear el primero
                </Link>
              }
            >
              Creá un módulo por video, subí el video y cargá las preguntas de la evaluación.
            </Alert>
          ) : null}
        </>
      )}
    </>
  );
}
