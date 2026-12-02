// Compra de un curso: crea el pago y la preferencia de Mercado Pago, y habilita el acceso a ese
// curso cuando el pago se aprueba (webhook o confirmación al volver al sitio). Es idempotente.
import mongoose from 'mongoose';
import { Pago, User, sePuedeComprar } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { addDays } from '../utils/dates.js';
import { restarDias, sumarDias } from './cursos.service.js';
import { mapPaymentStatus } from './mercadopago.service.js';

const isHttps = (url) => /^https:\/\//i.test(url ?? '');

export function createPaymentService({ config, mercadopago, instructores, logger }) {
  /**
   * Suma los días comprados a partir del vencimiento actual (o de hoy, si ya venció). Si es una
   * compra de cupos de un instructor, crea los cupos e inscribe a los alumnos anotados al pagar.
   */
  async function grantAccess(pago, now) {
    // Reserva atómica: si el webhook y la confirmación llegan a la vez, solo uno otorga el acceso.
    const reservado = await Pago.findOneAndUpdate(
      { _id: pago._id, acceso_otorgado_en: null },
      { $set: { acceso_otorgado_en: now } },
      { returnDocument: 'after' },
    );
    if (!reservado) return Pago.findById(pago._id);
    if (reservado.tipo === 'cupos') {
      await instructores.aplicarPagoAprobado(reservado, now);
      return reservado;
    }

    const user = reservado.usuario ? await User.findById(reservado.usuario) : null;
    if (!user || !reservado.curso) return reservado;
    const acceso = await sumarDias({ usuario: user._id, curso: reservado.curso, dias: reservado.dias_acceso, origen: 'pago', now });

    reservado.acceso_hasta = acceso.fecha_expiracion;
    await reservado.save();
    logger.info('Acceso habilitado por pago aprobado', {
      pagoId: reservado.id,
      userId: user.id,
      cursoId: String(reservado.curso),
      hasta: acceso.fecha_expiracion,
    });
    return reservado;
  }

  /** Reembolso o contracargo: se descuentan los días que había dado ese pago. */
  async function revokeAccess(pago, now) {
    const marcado = await Pago.findOneAndUpdate(
      { _id: pago._id, acceso_otorgado_en: { $ne: null }, acceso_revocado_en: null },
      { $set: { acceso_revocado_en: now } },
      { returnDocument: 'after' },
    );
    if (!marcado) return Pago.findById(pago._id);
    if (marcado.tipo === 'cupos') {
      await instructores.anularPago(marcado, now);
      return marcado;
    }
    if (marcado.usuario && marcado.curso) {
      await restarDias({ usuario: marcado.usuario, curso: marcado.curso, dias: marcado.dias_acceso, now });
    }
    logger.warn('Acceso revocado por reembolso', { pagoId: marcado.id });
    return marcado;
  }

  /** Aplica lo que informa Mercado Pago sobre un pago (idempotente). */
  async function applyPayment(payment, { now = new Date() } = {}) {
    const ref = payment?.external_reference;
    if (!ref || !mongoose.isObjectIdOrHexString(ref)) return null;
    const pago = await Pago.findById(ref);
    if (!pago) {
      logger.warn('Pago de Mercado Pago sin registro propio', { external_reference: ref, payment_id: payment?.id });
      return null;
    }

    const estado = mapPaymentStatus(payment.status);
    pago.estado = estado;
    pago.estado_detalle = payment.status_detail ?? '';
    pago.payment_id = payment.id != null ? String(payment.id) : pago.payment_id;
    pago.metodo = payment.payment_method_id ?? pago.metodo;
    pago.monto_cobrado = payment.transaction_amount ?? pago.monto_cobrado;
    await pago.save();

    if (estado === 'aprobado' && !pago.acceso_otorgado_en) {
      const montoOk = Number(payment.transaction_amount) + 0.005 >= pago.monto;
      if (payment.currency_id !== pago.moneda || !montoOk) {
        logger.error('Pago aprobado con monto o moneda distintos a los esperados', {
          pagoId: pago.id,
          esperado: `${pago.monto} ${pago.moneda}`,
          recibido: `${payment.transaction_amount} ${payment.currency_id}`,
        });
        return pago;
      }
      return grantAccess(pago, now);
    }
    if (estado === 'reembolsado' && pago.acceso_otorgado_en && !pago.acceso_revocado_en) {
      return revokeAccess(pago, now);
    }
    return pago;
  }

  /** Verifica que el curso se pueda comprar (y que los pagos estén habilitados). */
  function exigirComprable(curso) {
    if (!mercadopago.enabled) {
      throw new HttpError(503, 'Los pagos todavía no están habilitados. Escribinos y te ayudamos.', { code: 'pagos_no_disponibles' });
    }
    if (!curso?.publicado) throw new HttpError(404, 'No encontramos ese curso.', { code: 'curso_no_encontrado' });
    if (curso.gratis) throw new HttpError(409, 'Este curso es gratis: no hace falta comprarlo.', { code: 'curso_gratis' });
    if (!sePuedeComprar(curso)) {
      throw new HttpError(409, 'El precio de este curso todavía no está definido.', { code: 'precio_no_definido' });
    }
  }

  /**
   * Crea el registro del pago y la preferencia de Mercado Pago; devuelve la URL de pago.
   * `cantidad` > 1 o `tipo: 'cupos'`: accesos que compra un instructor para sus alumnos.
   */
  async function crearCheckout(user, curso, { tipo = 'curso', cantidad = 1, alumnos = [], now = new Date() } = {}) {
    exigirComprable(curso);
    const accesos = cantidad === 1 ? '1 acceso' : `${cantidad} accesos`;
    const concepto = (
      tipo === 'cupos'
        ? `${curso.titulo} · ${accesos} de ${curso.dias_acceso} días`
        : `${curso.titulo} · ${curso.dias_acceso} días de acceso`
    ).slice(0, 200);
    const pago = await Pago.create({
      usuario: user._id,
      email: user.email,
      curso: curso._id,
      tipo,
      cantidad,
      alumnos,
      concepto,
      monto: Math.round(curso.precio * cantidad * 100) / 100,
      moneda: curso.moneda,
      dias_acceso: curso.dias_acceso,
    });

    const vuelta = `${config.frontendUrl}/app/pago?pago=${pago.id}`;
    const preferencia = {
      items: [
        {
          id: `${tipo === 'cupos' ? 'cupos' : 'curso'}-${curso.slug}`.slice(0, 120),
          title: concepto,
          quantity: cantidad,
          unit_price: curso.precio,
          currency_id: curso.moneda,
        },
      ],
      payer: { email: user.email, name: user.nombre },
      external_reference: pago.id,
      back_urls: { success: vuelta, pending: vuelta, failure: vuelta },
      statement_descriptor: config.mercadopago.statementDescriptor,
      metadata: { pago_id: pago.id },
      expires: true,
      expiration_date_from: now.toISOString(),
      expiration_date_to: addDays(now, 2).toISOString(),
    };
    // Mercado Pago solo acepta HTTPS (no localhost) para volver solo al sitio y para las notificaciones.
    if (isHttps(config.frontendUrl)) preferencia.auto_return = 'approved';
    if (isHttps(config.mercadopago.notificationUrl)) preferencia.notification_url = config.mercadopago.notificationUrl;

    let respuesta;
    try {
      respuesta = await mercadopago.createPreference(preferencia, `checkout-${pago.id}`);
    } catch (err) {
      pago.estado = 'cancelado';
      pago.estado_detalle = 'no_se_pudo_crear_la_preferencia';
      await pago.save();
      throw err;
    }

    pago.preference_id = respuesta?.id ?? null;
    await pago.save();
    const url = mercadopago.testMode ? (respuesta?.sandbox_init_point ?? respuesta?.init_point) : respuesta?.init_point;
    if (!url) throw new HttpError(502, 'Mercado Pago no devolvió el enlace de pago.', { code: 'mercadopago_sin_enlace' });
    return { pago_id: pago.id, url };
  }

  return {
    applyPayment,
    exigirComprable,

    /** Un alumno compra su acceso a un curso. */
    startCheckout: (user, curso, opts = {}) => crearCheckout(user, curso, { ...opts, tipo: 'curso', cantidad: 1 }),

    /** Un instructor compra `cantidad` accesos; `alumnos` se inscriben cuando se aprueba el pago. */
    startCheckoutCupos: (instructor, curso, { cantidad, alumnos = [], now } = {}) =>
      crearCheckout(instructor, curso, { tipo: 'cupos', cantidad, alumnos, now }),

    /**
     * Al volver de Mercado Pago el navegador pide confirmar el pago: se consulta a Mercado Pago
     * en el momento (no hace falta esperar el webhook) y se aplica el resultado.
     */
    async confirmForUser(user, { pagoId, paymentId }) {
      const pago = await Pago.findOne({ _id: pagoId, usuario: user._id });
      if (!pago) throw new HttpError(404, 'No encontramos ese pago.', { code: 'pago_no_encontrado' });
      if (pago.acceso_otorgado_en) return pago;

      let payment = null;
      if (paymentId) {
        payment = await mercadopago.getPayment(paymentId);
        if (String(payment?.external_reference) !== pago.id) {
          throw new HttpError(400, 'Ese pago no corresponde a esta compra.', { code: 'pago_no_corresponde' });
        }
      } else {
        const busqueda = await mercadopago.searchPaymentsByReference(pago.id);
        payment = busqueda?.results?.[0] ?? null;
      }
      return payment ? ((await applyPayment(payment)) ?? pago) : pago;
    },
  };
}

export function serializePago(p) {
  const curso = p.curso && typeof p.curso === 'object' && p.curso.titulo ? p.curso : null;
  return {
    id: String(p._id),
    tipo: p.tipo ?? 'curso',
    cantidad: p.cantidad ?? 1,
    alumnos: (p.alumnos ?? []).map((a) => ({ nombre: a.nombre, email: a.email })),
    curso: curso ? { id: String(curso._id), slug: curso.slug, titulo: curso.titulo } : p.curso ? { id: String(p.curso) } : null,
    estado: p.estado,
    estado_detalle: p.estado_detalle,
    concepto: p.concepto,
    monto: p.monto,
    moneda: p.moneda,
    dias_acceso: p.dias_acceso,
    metodo: p.metodo,
    payment_id: p.payment_id,
    acceso_hasta: p.acceso_hasta,
    creado_en: p.creado_en,
  };
}
