import { Alert } from './Alert.jsx';
import { formatDate, pluralDias } from '../lib/format.js';
import { renewHref, SITE } from '../config/site.js';

const AVISO_DIAS = 7;

/** Estado del acceso temporal: cuándo vence, aviso si falta poco y qué hacer si venció. */
export function AccessBanner({ acceso }) {
  if (!acceso) return null;
  const fecha = formatDate(acceso.fecha_expiracion);
  const msRestantes = new Date(acceso.fecha_expiracion).getTime() - Date.now();

  if (acceso.rol === 'admin') {
    return (
      <Alert tone="info" title="Cuenta administradora">
        Tu acceso no vence.
      </Alert>
    );
  }

  if (acceso.tiene_acceso) {
    const dias = acceso.dias_restantes;
    if (dias <= AVISO_DIAS) {
      const cuando = msRestantes < 24 * 3600_000 ? 'en menos de 24 horas' : `en ${pluralDias(dias)}`;
      return (
        <Alert
          tone="warning"
          title={`Tu acceso vence ${cuando}`}
          action={
            <a className="btn btn--sm btn--outline" href={renewHref}>
              Pedir renovación
            </a>
          }
        >
          Podés ver los videos hasta el <strong>{fecha}</strong>. Si necesitás más tiempo, escribinos.
        </Alert>
      );
    }
    return (
      <Alert tone="success" title="Acceso activo">
        Podés ver los videos hasta el <strong>{fecha}</strong> (quedan {pluralDias(dias)}).
      </Alert>
    );
  }

  if (acceso.motivo === 'acceso_expirado') {
    return (
      <Alert
        tone="danger"
        title="Tu acceso a los videos venció"
        action={
          <a className="btn btn--sm btn--primary" href={renewHref}>
            Solicitar renovación
          </a>
        }
      >
        El período de {pluralDias(SITE.diasDeAcceso)} terminó el <strong>{fecha}</strong>. Para volver a ver la serie, contactá a SACSEVI y
        renovamos tu acceso.
      </Alert>
    );
  }

  return (
    <Alert
      tone="danger"
      title="Tu cuenta está desactivada"
      action={
        <a className="btn btn--sm btn--primary" href={renewHref}>
          Contactar a SACSEVI
        </a>
      }
    >
      Por el momento no podés ver los videos. Escribinos para reactivarla.
    </Alert>
  );
}
