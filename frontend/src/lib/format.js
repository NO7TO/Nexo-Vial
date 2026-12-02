const dateFormat = new Intl.DateTimeFormat('es-UY', { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('es-UY', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export const formatDate = (value) => dateFormat.format(new Date(value));
export const formatDateTime = (value) => dateTimeFormat.format(new Date(value));

export function formatDuration(totalSeconds = 0) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export const pluralDias = (n) => (n === 1 ? '1 día' : `${n} días`);
/** 60 → «1 hora», 1440 → «24 horas», 90 → «90 minutos». */
export const formatMinutos = (m) => (m % 60 === 0 ? (m === 60 ? '1 hora' : `${m / 60} horas`) : m === 1 ? '1 minuto' : `${m} minutos`);
export const pluralModulos = (n) => (n === 1 ? '1 módulo' : `${n} módulos`);

export const firstName = (nombre = '') => nombre.trim().split(/\s+/)[0] || '';

const moneyFormats = new Map();
/** 2490 UYU → "$ 2.490" · 49 USD → "US$ 49" */
export function formatMoney(monto, moneda = 'UYU') {
  if (!moneyFormats.has(moneda)) {
    moneyFormats.set(
      moneda,
      new Intl.NumberFormat('es-UY', { style: 'currency', currency: moneda, maximumFractionDigits: 2, minimumFractionDigits: 0 }),
    );
  }
  return moneyFormats.get(moneda).format(monto ?? 0);
}

export const ROL_LABEL = { alumno: 'Alumno', instructor: 'Instructor', editor: 'Editor', admin: 'Administrador' };

/** 1500 s → "25 min" · 16200 s → "4 h 30 min" */
export function formatLongDuration(totalSeconds = 0) {
  const min = Math.max(1, Math.round(totalSeconds / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const PAGO_ESTADO = {
  pendiente: { label: 'Pendiente', tag: 'tag--amber' },
  en_proceso: { label: 'En proceso', tag: 'tag--amber' },
  aprobado: { label: 'Aprobado', tag: 'tag--green' },
  rechazado: { label: 'Rechazado', tag: 'tag--red' },
  cancelado: { label: 'Cancelado', tag: 'tag--muted' },
  reembolsado: { label: 'Reembolsado', tag: 'tag--muted' },
};

/**
 * Estado de un pago para mostrar. Una compra que se inició y que Mercado Pago nunca informó (la
 * persona tocó «Comprar» y no pagó) figura «Sin completar»: no se cobró nada.
 */
export function estadoDePago(p) {
  if (p.estado === 'pendiente' && !p.payment_id) return { label: 'Sin completar', tag: 'tag--muted' };
  return PAGO_ESTADO[p.estado] ?? { label: p.estado, tag: '' };
}
