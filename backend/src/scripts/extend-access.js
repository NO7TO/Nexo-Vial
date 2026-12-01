// Habilita o extiende el acceso al curso de un usuario sin pasar por el pago (por ejemplo, una beca o un convenio).
// También se puede hacer desde el panel de admin (Usuarios).
//   npm run access:extend -- persona@empresa.com          -> +90 días (ACCESS_DAYS)
//   npm run access:extend -- persona@empresa.com 30       -> +30 días
// Si el acceso ya venció, los días se cuentan desde hoy; si sigue vigente, se suman al vencimiento actual.
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/index.js';
import { addDays } from '../utils/dates.js';

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const [email, diasArg] = process.argv.slice(2);
const dias = diasArg ? Number.parseInt(diasArg, 10) : config.accessDays;

if (!email || !Number.isInteger(dias) || dias <= 0) {
  console.error('Uso: npm run access:extend -- <email> [días]');
  process.exit(1);
}

try {
  await connectDB(config.mongodbUri);
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No existe un usuario con el email ${email}`);

  const now = new Date();
  const base = user.fecha_expiracion && user.fecha_expiracion > now ? user.fecha_expiracion : now;
  user.fecha_expiracion = addDays(base, dias);
  user.activo = true;
  user.fecha_desactivacion = null;
  await user.save();

  console.log(`✔ ${user.email}: acceso vigente hasta ${user.fecha_expiracion.toISOString()} (+${dias} días)`);
  await disconnectDB();
} catch (err) {
  console.error(`Error: ${err.message}`);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
