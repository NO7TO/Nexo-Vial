const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

function serialize(meta) {
  if (!meta) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    out[k] = v instanceof Error ? { message: v.message, name: v.name, stack: v.stack } : v;
  }
  return out;
}

/**
 * Logger mínimo: texto legible en desarrollo, JSON por línea en producción.
 * Nunca registra contraseñas, tokens ni querystrings (ver requestLogger).
 */
export function createLogger({ level = 'info', json = false } = {}) {
  const min = LEVELS[level] ?? LEVELS.info;
  const write = (lvl, msg, meta) => {
    if (LEVELS[lvl] < min) return;
    const data = serialize(meta);
    const line = json
      ? JSON.stringify({ t: new Date().toISOString(), level: lvl, msg, ...data })
      : `[${new Date().toISOString()}] ${lvl.toUpperCase().padEnd(5)} ${msg}${data && Object.keys(data).length ? ` ${JSON.stringify(data)}` : ''}`;
    (lvl === 'error' || lvl === 'warn' ? console.error : console.log)(line);
  };
  return {
    debug: (msg, meta) => write('debug', msg, meta),
    info: (msg, meta) => write('info', msg, meta),
    warn: (msg, meta) => write('warn', msg, meta),
    error: (msg, meta) => write('error', msg, meta),
  };
}

export const silentLogger = createLogger({ level: 'silent' });
