import { precioDe } from './CourseOffer.jsx';
import { formatDate, pluralDias } from '../lib/format.js';

/** Estado del acceso a un curso, tal como lo ve el alumno. */
export function EstadoCurso({ curso, acceso }) {
  if (!curso.publicado) return <span className="tag tag--muted">Borrador</span>;
  switch (acceso.motivo) {
    case 'staff':
      return <span className="tag tag--teal">Acceso de staff</span>;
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
    default:
      return <span className="tag">{precioDe(curso) ?? 'Sin comprar'}</span>;
  }
}
