import { Link } from 'react-router';
import { Alert } from './Alert.jsx';
import { Icon } from './Icon.jsx';
import { Spinner } from './PageLoader.jsx';
import { useCheckout } from '../hooks/useCheckout.js';
import { contactHref, helpHref } from '../config/site.js';
import { formatDate, formatMoney, pluralDias } from '../lib/format.js';

function BuyButton({ label, curso, renovar = false }) {
  const checkout = useCheckout(curso?.slug);
  if (!curso?.pagos_habilitados) {
    return (
      <a className="btn btn--outline" href={contactHref}>
        {renovar ? 'Escribinos para renovar' : 'Escribinos para comprar'} <Icon name="mail" />
      </a>
    );
  }
  return (
    <>
      <button type="button" className="btn btn--primary btn--lg" onClick={checkout.start} disabled={checkout.loading}>
        {checkout.loading ? <Spinner /> : <Icon name="card" />} {label}
      </button>
      {checkout.error ? (
        <Alert tone="danger" title="No pudimos iniciar el pago">
          {checkout.error.message}
        </Alert>
      ) : null}
    </>
  );
}

/**
 * Estado del acceso a un curso con la acción que corresponde: comprar, renovar o escribirnos.
 * `curso` son los datos públicos de ese curso (dirección, precio, moneda, días de acceso).
 */
export function AccessCard({ acceso, curso }) {
  if (!acceso) return null;
  const dias = curso?.dias_acceso ?? 90;
  const precio = curso?.precio > 0 ? formatMoney(curso.precio, curso.moneda) : null;

  if (acceso.motivo === 'staff') {
    return (
      <Alert tone="info" title={acceso.rol === 'admin' ? 'Acceso de administrador' : 'Acceso de instructor'}>
        <p>
          Ves todos los módulos desbloqueados y tu acceso no vence. Los módulos, las preguntas y el avance de los alumnos se gestionan en el{' '}
          <Link to="/panel">panel</Link>.
        </p>
      </Alert>
    );
  }

  if (acceso.motivo === 'sin_compra' || acceso.motivo === 'acceso_expirado') {
    const vencido = acceso.motivo === 'acceso_expirado';
    return (
      <section className="buy" aria-labelledby="buy-title">
        <div className="buy__text">
          <p className="buy__kicker">{vencido ? 'Tu acceso venció' : 'Acceso al curso'}</p>
          <h2 id="buy-title">{vencido ? 'Renová tu acceso para seguir cursando' : 'Comprá el curso para empezar'}</h2>
          <p>
            {vencido
              ? `Tu acceso terminó el ${formatDate(acceso.fecha_expiracion)}. Tu avance queda guardado: al renovar seguís donde quedaste.`
              : null}
            {!vencido ? 'Con un único pago tenés acceso a todos los módulos y sus evaluaciones.' : null}
          </p>
          <ul className="buy__list">
            <li>
              <Icon name="clock" /> {pluralDias(dias)} de acceso desde el pago
            </li>
            <li>
              <Icon name="lock" /> Pago seguro con Mercado Pago
            </li>
          </ul>
        </div>
        <div className="buy__action">
          {precio ? <p className="buy__price">{precio}</p> : null}
          <BuyButton label={vencido ? 'Renovar con Mercado Pago' : 'Comprar con Mercado Pago'} curso={curso} renovar={vencido} />
        </div>
      </section>
    );
  }

  if (acceso.motivo === 'curso_gratis') {
    return (
      <p className="access-note">
        <Icon name="checkCircle" /> Curso gratuito: tenés acceso a todos los módulos.
      </p>
    );
  }

  if (acceso.motivo === 'usuario_inactivo') {
    return (
      <Alert tone="danger" title="Tu cuenta está desactivada">
        <p>
          Si creés que es un error, <a href={helpHref}>escribinos</a> y lo revisamos.
        </p>
      </Alert>
    );
  }

  // Acceso vigente
  if (acceso.dias_restantes <= 7) {
    return (
      <Alert
        tone="warning"
        title={`Tu acceso vence en ${pluralDias(acceso.dias_restantes)}`}
        action={<BuyButton label="Renovar" curso={curso} renovar />}
      >
        <p>Vence el {formatDate(acceso.fecha_expiracion)}. Si renovás ahora, los días se suman a los que te quedan.</p>
      </Alert>
    );
  }
  return (
    <p className="access-note">
      <Icon name="checkCircle" /> Acceso vigente hasta el <strong>{formatDate(acceso.fecha_expiracion)}</strong> (
      {pluralDias(acceso.dias_restantes)}).
    </p>
  );
}
