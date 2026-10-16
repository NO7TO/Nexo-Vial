export const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(date, days) {
  return new Date(new Date(date).getTime() + days * DAY_MS);
}

/** Días (redondeados hacia arriba) que faltan hasta `date`; 0 si ya pasó. */
export function daysUntil(date, now = new Date()) {
  const ms = new Date(date).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / DAY_MS) : 0;
}

export function minDate(...dates) {
  const valid = dates.filter(Boolean).map((d) => new Date(d));
  return new Date(Math.min(...valid.map((d) => d.getTime())));
}
