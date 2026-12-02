import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import { Alert } from '../components/Alert.jsx';
import { Icon } from '../components/Icon.jsx';
import { PageLoader, Spinner } from '../components/PageLoader.jsx';
import { useCheckout } from '../hooks/useCheckout.js';
import { helpHref } from '../config/site.js';
import { formatDate, formatMoney, pluralDias } from '../lib/format.js';
import { irA } from '../lib/navegar.js';
import '../styles/app.css';

// Mientras Mercado Pago no confirma, se vuelve a consultar cada 5 s durante unos 2 minutos.
const REINTENTO_MS = 5000;
const MAX_REINTENTOS = 24;
const PENDIENTES = new Set(['pendiente', 'en_proceso']);

function RetryCheckout({ slug, label = 'Intentar de nuevo' }) {
  const checkout = useCheckout(slug);
  return (
    <>
      <button type="button" className="btn btn--primary" onClick={checkout.start} disabled={checkout.loading}>
        {checkout.loading ? <Spinner /> : <Icon name="card" />} {label}
      </button>
      {checkout.error ? (
        <Alert tone="danger" title="No pudimos iniciar el pago" className="mt">
          {checkout.error.message}
        </Alert>
      ) : null}
    </>
  );
}

/** Pago de cupos de un instructor que no se completó: se reintenta con los mismos alumnos. */
function RetryCupos({ pagoId, label }) {
  const [state, setState] = useState({ loading: false, error: null });
  const reintentar = async () => {
    setState({ loading: true, error: null });
    try {
      const { url } = await api.instructor.reintentarPago(pagoId);
      irA(url);
    } catch (error) {
      setState({ loading: false, error });
    }
  };
  return (
    <>
      <button type="button" className="btn btn--primary" onClick={reintentar} disabled={state.loading}>
        {state.loading ? <Spinner /> : <Icon name="card" />} {label}
      </button>
      {state.error ? (
        <Alert tone="danger" title="No pudimos iniciar el pago" className="mt">
          {state.error.message}
        </Alert>
      ) : null}
    </>
  );
}

const nombres = (alumnos) => {
  const n = alumnos.map((a) => a.nombre);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n.at(-1)}` : n[0];
};

function Resultado({ icon, tone, title, children, actions }) {
  return (
    <section className={`pay-result pay-result--${tone}`} aria-live="polite">
      <span className="pay-result__icon" aria-hidden="true">
        <Icon name={icon} size={36} />
      </span>
      <h1>{title}</h1>
      <div className="pay-result__text">{children}</div>
      {actions ? <div className="pay-result__actions">{actions}</div> : null}
    </section>
  );
}

/** Compra de un instructor: cupos sueltos o alumnos que anotó al pagar. */
function ResultadoCupos({ pago, curso, cupos, sinPagar, agotado, revisar }) {
  const titulo = curso?.titulo ?? 'el curso';
  const aMisAlumnos = (
    <Link className="btn btn--outline" to="/instructor">
      Ir a mis alumnos
    </Link>
  );
  if (pago.estado === 'aprobado') {
    const anotados = pago.alumnos ?? [];
    return (
      <Resultado
        icon="checkCircle"
        tone="success"
        title="¡Pago aprobado!"
        actions={
          anotados.length ? (
            <Link className="btn btn--primary btn--lg" to="/instructor">
              Ir a mis alumnos <Icon name="arrowRight" />
            </Link>
          ) : (
            <>
              <Link className="btn btn--primary btn--lg" to={curso ? `/instructor/anotar?curso=${curso.slug}` : '/instructor/anotar'}>
                Anotar alumnos <Icon name="arrowRight" />
              </Link>
              {aMisAlumnos}
            </>
          )
        }
      >
        {anotados.length ? (
          <p>
            Ya {anotados.length === 1 ? 'quedó anotado' : 'quedaron anotados'} en «{titulo}»: {nombres(anotados)}.{' '}
            {cupos?.email_habilitado === false
              ? 'Por ahora el sitio no manda emails: en Mis alumnos, copiá el enlace de invitación de cada uno y mandáselo.'
              : 'Les mandamos un email para que activen su cuenta (o, si ya tenían cuenta, para avisarles).'}
          </p>
        ) : (
          <p>
            Compraste {pago.cantidad === 1 ? '1 acceso' : `${pago.cantidad} accesos`} a «{titulo}» por{' '}
            {formatMoney(pago.monto, pago.moneda)}. Ya podés anotar a tus alumnos.
          </p>
        )}
        {cupos?.disponibles ? (
          <p className="muted">
            Te {cupos.disponibles === 1 ? 'queda 1 cupo disponible' : `quedan ${cupos.disponibles} cupos disponibles`} en este curso.
          </p>
        ) : null}
        <p className="muted">Mercado Pago te envía el comprobante por correo.</p>
      </Resultado>
    );
  }
  if (PENDIENTES.has(pago.estado) && !sinPagar) {
    return (
      <Resultado
        icon="clock"
        tone="warning"
        title="Tu pago está en proceso"
        actions={
          <>
            <button type="button" className="btn btn--primary" onClick={revisar}>
              <Icon name="refresh" /> Volver a revisar
            </button>
            {aMisAlumnos}
          </>
        }
      >
        <p>
          Mercado Pago todavía no confirmó el pago. Si pagaste en efectivo (Abitab, Redpagos) o con transferencia, puede demorar un poco:
          cuando se acredite, {pago.alumnos?.length ? 'los alumnos quedan anotados solos' : 'los cupos aparecen solos en Mis alumnos'}.
        </p>
        {!agotado ? (
          <p className="muted pay-result__polling">
            <Spinner /> Revisando automáticamente…
          </p>
        ) : null}
      </Resultado>
    );
  }
  if (pago.estado === 'reembolsado') {
    return (
      <Resultado icon="info" tone="info" title="Este pago fue devuelto" actions={aMisAlumnos}>
        <p>
          El importe se reintegró a tu medio de pago y se anularon esos cupos. Si tenés dudas, <a href={helpHref}>escribinos</a>.
        </p>
      </Resultado>
    );
  }
  const rechazado = pago.estado === 'rechazado';
  return (
    <Resultado
      icon="xCircle"
      tone="danger"
      title={rechazado ? 'El pago fue rechazado' : 'No se completó el pago'}
      actions={
        <>
          <RetryCupos pagoId={pago.id} label={rechazado ? 'Probar con otro medio de pago' : 'Volver a Mercado Pago'} />
          {aMisAlumnos}
        </>
      }
    >
      <p>
        {rechazado ? 'Mercado Pago no aprobó el pago y no se hizo ningún cobro.' : 'No se hizo ningún cobro.'}{' '}
        {pago.alumnos?.length
          ? `${nombres(pago.alumnos)} todavía no ${pago.alumnos.length === 1 ? 'está anotado' : 'están anotados'}.`
          : ''}
      </p>
      {sinPagar && PENDIENTES.has(pago.estado) ? (
        <p className="muted">
          Si ya pagaste y Mercado Pago te mostró el comprobante, esperá unos minutos y{' '}
          <button type="button" className="link-button" onClick={revisar}>
            volvé a revisar
          </button>
          .
        </p>
      ) : null}
    </Resultado>
  );
}

/** Página a la que vuelve Mercado Pago después de pagar (o de cancelar el pago). */
export default function Pago() {
  const [params] = useSearchParams();
  const pagoId = params.get('pago');
  const paymentParam = params.get('payment_id') ?? params.get('collection_id');
  const paymentId = paymentParam && /^\d+$/.test(paymentParam) ? paymentParam : undefined;
  const statusParam = params.get('status') ?? params.get('collection_status');
  // Volvió con «Volver al sitio» sin pagar: Mercado Pago no manda un pago.
  const sinPagar = !paymentId && (!statusParam || statusParam === 'null');

  const [state, setState] = useState({ status: 'loading', pago: null, curso: null, acceso: null, cupos: null, error: null });
  const [reintentos, setReintentos] = useState(0);
  const timer = useRef(null);

  const confirmar = useCallback(
    async (signal) => {
      try {
        const { pago, curso, acceso, cupos } = await api.confirmarPago({ pago_id: pagoId, payment_id: paymentId }, { signal });
        setState({ status: 'ready', pago, curso, acceso, cupos, error: null });
      } catch (error) {
        if (error.name === 'AbortError') return;
        setState({ status: 'error', pago: null, curso: null, acceso: null, cupos: null, error });
      }
    },
    [pagoId, paymentId],
  );

  useEffect(() => {
    if (!pagoId) return undefined;
    const ctrl = new AbortController();
    confirmar(ctrl.signal);
    return () => ctrl.abort();
  }, [pagoId, confirmar]);

  // Pago pendiente: se vuelve a consultar sola, hasta un máximo de intentos.
  const pendiente = state.status === 'ready' && PENDIENTES.has(state.pago?.estado) && !sinPagar;
  useEffect(() => {
    if (!pendiente || reintentos >= MAX_REINTENTOS) return undefined;
    timer.current = setTimeout(() => {
      setReintentos((n) => n + 1);
      confirmar();
    }, REINTENTO_MS);
    return () => clearTimeout(timer.current);
  }, [pendiente, reintentos, confirmar]);

  const revisar = () => {
    setReintentos(0);
    setState((s) => ({ ...s, status: 'loading' }));
    confirmar();
  };

  let contenido;
  if (!pagoId) {
    contenido = (
      <Resultado
        icon="info"
        tone="info"
        title="No hay un pago para revisar"
        actions={
          <Link className="btn btn--primary" to="/app">
            Ir a mis cursos
          </Link>
        }
      >
        <p>Esta página se abre sola al volver de Mercado Pago.</p>
      </Resultado>
    );
  } else if (state.status === 'loading') {
    contenido = <PageLoader label="Confirmando tu pago con Mercado Pago…" />;
  } else if (state.status === 'error') {
    contenido = (
      <Resultado
        icon="alert"
        tone="danger"
        title="No pudimos revisar el pago"
        actions={
          <>
            <button type="button" className="btn btn--primary" onClick={revisar}>
              <Icon name="refresh" /> Volver a revisar
            </button>
            <Link className="btn btn--outline" to="/app">
              Ir a mis cursos
            </Link>
          </>
        }
      >
        <p>{state.error.message}</p>
        <p className="muted">
          Si Mercado Pago te mostró el pago como aprobado, no lo repitas: <a href={helpHref}>escribinos</a> y lo revisamos.
        </p>
      </Resultado>
    );
  } else if (state.pago.tipo === 'cupos') {
    contenido = <ResultadoCupos {...state} sinPagar={sinPagar} agotado={reintentos >= MAX_REINTENTOS} revisar={revisar} />;
  } else {
    const { pago, curso, acceso } = state;
    const alCurso = curso ? `/app/cursos/${curso.slug}` : '/app';
    if (pago.estado === 'aprobado') {
      contenido = (
        <Resultado
          icon="checkCircle"
          tone="success"
          title={curso ? `¡Pago aprobado! Ya tenés acceso a «${curso.titulo}»` : '¡Pago aprobado! Ya tenés acceso al curso'}
          actions={
            <Link className="btn btn--primary btn--lg" to={alCurso}>
              Empezar el curso <Icon name="arrowRight" />
            </Link>
          }
        >
          <p>
            Pagaste {formatMoney(pago.monto, pago.moneda)} por {pluralDias(pago.dias_acceso)} de acceso.
            {acceso?.fecha_expiracion ? (
              <>
                {' '}
                Tu acceso está habilitado hasta el <strong>{formatDate(acceso.fecha_expiracion)}</strong>.
              </>
            ) : null}
          </p>
          <p className="muted">Mercado Pago te envía el comprobante por correo.</p>
        </Resultado>
      );
    } else if (PENDIENTES.has(pago.estado) && !sinPagar) {
      const agotado = reintentos >= MAX_REINTENTOS;
      contenido = (
        <Resultado
          icon="clock"
          tone="warning"
          title="Tu pago está en proceso"
          actions={
            <>
              <button type="button" className="btn btn--primary" onClick={revisar}>
                <Icon name="refresh" /> Volver a revisar
              </button>
              <Link className="btn btn--outline" to={alCurso}>
                Ir al curso
              </Link>
            </>
          }
        >
          <p>
            Mercado Pago todavía no confirmó el pago. Si pagaste en efectivo (Abitab, Redpagos) o con transferencia, puede demorar un poco:
            cuando se acredite, tu acceso se habilita solo.
          </p>
          {!agotado ? (
            <p className="muted pay-result__polling">
              <Spinner /> Revisando automáticamente…
            </p>
          ) : null}
        </Resultado>
      );
    } else if (pago.estado === 'reembolsado') {
      contenido = (
        <Resultado
          icon="info"
          tone="info"
          title="Este pago fue devuelto"
          actions={
            <Link className="btn btn--primary" to={alCurso}>
              Ir al curso
            </Link>
          }
        >
          <p>
            El importe se reintegró a tu medio de pago. Si tenés dudas, <a href={helpHref}>escribinos</a>.
          </p>
        </Resultado>
      );
    } else {
      // Rechazado, cancelado o volvió sin pagar.
      const rechazado = pago.estado === 'rechazado';
      contenido = (
        <Resultado
          icon="xCircle"
          tone="danger"
          title={rechazado ? 'El pago fue rechazado' : 'No se completó el pago'}
          actions={
            <>
              {curso ? (
                <RetryCheckout slug={curso.slug} label={rechazado ? 'Probar con otro medio de pago' : 'Volver a Mercado Pago'} />
              ) : null}
              <Link className="btn btn--outline" to={alCurso}>
                Ir al curso
              </Link>
            </>
          }
        >
          <p>
            {rechazado
              ? 'Mercado Pago no aprobó el pago y no se hizo ningún cobro. Podés intentarlo de nuevo con otra tarjeta u otro medio.'
              : 'No se hizo ningún cobro. Cuando quieras, podés volver a intentarlo.'}
          </p>
          {sinPagar && PENDIENTES.has(pago.estado) ? (
            <p className="muted">
              Si ya pagaste y Mercado Pago te mostró el comprobante, esperá unos minutos y{' '}
              <button type="button" className="link-button" onClick={revisar}>
                volvé a revisar
              </button>
              .
            </p>
          ) : null}
        </Resultado>
      );
    }
  }

  return (
    <>
      <title>Pago · Nexo Vial</title>
      <div className="app-page">
        <div className="container narrow">{contenido}</div>
      </div>
    </>
  );
}
