// Habilita o extiende el acceso de un usuario a un curso sin pasar por el pago (por ejemplo, una beca o un convenio).
// También se puede hacer desde el panel de admin (Alumnos → ficha del alumno).
//   npm run access:extend -- persona@empresa.com                       -> +días del curso (si hay un solo curso)
//   npm run access:extend -- persona@empresa.com 30                    -> +30 días
//   npm run access:extend -- persona@empresa.com 30 --curso manejo-preventivo
// Si el acceso ya venció, los días se cuentan desde hoy; si sigue vigente, se suman al vencimiento actual.
import { parseArgs } from 'node:util';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { Curso, User } from '../models/index.js';
import { findCurso, sumarDias } from '../services/cursos.service.js';

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const { values: flags, positionals } = parseArgs({ options: { curso: { type: 'string' } }, allowPositionals: true });
const [email, diasArg] = positionals;
const diasPedidos = diasArg ? Number.parseInt(diasArg, 10) : null;

if (!email || (diasArg && (!Number.isInteger(diasPedidos) || diasPedidos <= 0))) {
  console.error('Uso: npm run access:extend -- <email> [días] [--curso <dirección-del-curso>]');
  process.exit(1);
}

async function elegirCurso() {
  if (flags.curso) return findCurso(flags.curso);
  const cursos = await Curso.find({}).sort({ orden: 1 }).lean();
  if (cursos.length === 1) return cursos[0];
  if (cursos.length === 0) throw new Error('Todavía no hay cursos.');
  throw new Error(`Hay varios cursos: indicá cuál con --curso (${cursos.map((c) => c.slug).join(', ')}).`);
}

try {
  await connectDB(config.mongodbUri);
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No existe un usuario con el email ${email}`);
  const curso = await elegirCurso();
  const dias = diasPedidos ?? curso.dias_acceso ?? config.accessDays;

  const acceso = await sumarDias({ usuario: user._id, curso: curso._id, dias, origen: 'manual' });
  if (!user.activo) {
    user.activo = true;
    user.fecha_desactivacion = null;
    await user.save();
  }
  console.log(`✔ ${user.email}: acceso a «${curso.titulo}» vigente hasta ${acceso.fecha_expiracion.toISOString()} (+${dias} días)`);
  await disconnectDB();
} catch (err) {
  console.error(`Error: ${err.message}`);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
