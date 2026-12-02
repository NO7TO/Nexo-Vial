import { Alert } from '../../components/Alert.jsx';
import { formatDate, formatMoney, pluralDias } from '../../lib/format.js';

/** Cursos en los que un instructor puede anotar alumnos: gratis o con precio. */
export const cursosParaAnotar = (cursos = []) => cursos.filter((c) => c.gratis || c.se_puede_comprar);

export function precioPorAlumno(c) {
  if (c.gratis) return 'Gratis';
  if (!c.se_puede_comprar) return 'Precio a definir';
  return `${formatMoney(c.precio, c.moneda)} por alumno · ${pluralDias(c.dias_acceso)} de acceso`;
}

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Acceso de un alumno a un curso, como lo ve su instructor. */
export function EstadoAcceso({ acceso }) {
  switch (acceso?.motivo) {
    case 'curso_gratis':
      return <span className="tag tag--green">Gratis</span>;
    case 'acceso_activo':
      return acceso.dias_restantes <= 7 ? (
        <span className="tag tag--amber">Vence en {pluralDias(acceso.dias_restantes)}</span>
      ) : (
        <span className="tag tag--green">Hasta el {formatDate(acceso.fecha_expiracion)}</span>
      );
    case 'acceso_expirado':
      return <span className="tag tag--red">Venció el {formatDate(acceso.fecha_expiracion)}</span>;
    case 'usuario_inactivo':
      return <span className="tag tag--muted">Cuenta desactivada</span>;
    case 'staff':
      return <span className="tag tag--teal">Equipo de Nexo Vial</span>;
    default:
      return <span className="tag tag--muted">Sin acceso</span>;
  }
}

/** Estado de la cuenta del alumno: invitación pendiente o activa. */
export function EstadoCuenta({ alumno }) {
  if (alumno.pendiente_activacion) return <span className="tag tag--amber">Invitación pendiente</span>;
  if (!alumno.activo) return <span className="tag tag--muted">Desactivada</span>;
  return <span className="tag tag--green">Activa</span>;
}

/** Error de carga con botón para reintentar. */
export function ErrorCarga({ state, title }) {
  return (
    <Alert
      tone="danger"
      title={title}
      action={
        <button type="button" className="btn btn--sm btn--outline" onClick={state.reload}>
          Reintentar
        </button>
      }
    >
      {state.error.message}
    </Alert>
  );
}
