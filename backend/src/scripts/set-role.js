// Cambia el rol de un usuario (alumno, instructor, editor o admin).
//   npm run user:role -- persona@escuela.com instructor
// Alternativa sin terminal: ADMIN_EMAILS en las variables de entorno (ver .env.example).
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User, ROLES } from '../models/index.js';

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const [email, rol] = process.argv.slice(2);

if (!email || !ROLES.includes(rol)) {
  console.error(`Uso: npm run user:role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

try {
  await connectDB(config.mongodbUri);
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No existe un usuario con el email ${email}. Tiene que registrarse primero.`);
  user.rol = rol;
  await user.save();
  console.log(`✔ ${user.email} ahora es ${rol}.`);
  await disconnectDB();
} catch (err) {
  console.error(`Error: ${err.message}`);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
