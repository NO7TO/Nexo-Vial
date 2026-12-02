// Pone una contraseña nueva a una cuenta desde la terminal. Para emergencias: por ejemplo, si un
// administrador no puede ingresar y todavía no está configurado el envío de emails.
//   npm run user:password --prefix backend -- persona@mail.com
// Usa la base de MONGODB_URI (backend/.env). Pide la contraseña dos veces sin mostrarla y cierra
// las sesiones abiertas de esa cuenta.
import readline from 'node:readline';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/index.js';
import { createPasswordService } from '../services/password.service.js';
import { passwordSchema } from '../routes/auth.routes.js';

loadDotEnv();
const config = loadConfig(process.env, { warn: null });
const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error('Uso: npm run user:password --prefix backend -- <email>');
  process.exit(1);
}

/** Pregunta sin mostrar lo que se escribe (muestra asteriscos). */
function preguntarOculto(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let mostrando = true;
    rl._writeToOutput = (s) => {
      if (mostrando) rl.output.write(s);
      else if (!s.includes('\n') && !s.includes('\r')) rl.output.write('*');
    };
    rl.question(pregunta, (respuesta) => {
      rl.output.write('\n');
      rl.close();
      resolve(respuesta);
    });
    mostrando = false;
  });
}

try {
  await connectDB(config.mongodbUri);
  const user = await User.findOne({ email });
  if (!user) throw new Error(`No existe una cuenta con el email ${email}`);

  const nueva = await preguntarOculto(`Contraseña nueva para ${user.email}: `);
  const valida = passwordSchema.safeParse(nueva);
  if (!valida.success) throw new Error(valida.error.issues[0].message);
  const repetida = await preguntarOculto('Repetila: ');
  if (repetida !== nueva) throw new Error('Las contraseñas no coinciden.');

  await createPasswordService({ config, mailer: null }).cambiar(user, nueva);
  console.log(`✔ Listo: ${user.email} ya puede ingresar con la contraseña nueva. Se cerraron sus sesiones abiertas.`);
  await disconnectDB();
} catch (err) {
  console.error(`Error: ${err.message}`);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
