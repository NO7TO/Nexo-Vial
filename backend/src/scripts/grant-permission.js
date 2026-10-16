// Da (o quita) permiso a un usuario sobre un video restringido.
//   npm run access:grant -- persona@empresa.com gestion-de-riesgos-viales
//   npm run access:grant -- persona@empresa.com gestion-de-riesgos-viales --dias 60
//   npm run access:grant -- persona@empresa.com gestion-de-riesgos-viales --quitar
import { parseArgs } from 'node:util';
import { loadDotEnv, loadConfig } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User, Video, Permission } from '../models/index.js';
import { addDays } from '../utils/dates.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { dias: { type: 'string' }, quitar: { type: 'boolean', default: false }, nota: { type: 'string', default: '' } },
});
const [email, slug] = positionals;
if (!email || !slug) {
  console.error('Uso: npm run access:grant -- <email> <slug-del-video> [--dias N] [--quitar] [--nota "..."]');
  process.exit(1);
}

loadDotEnv();
const config = loadConfig(process.env, { warn: null });

try {
  await connectDB(config.mongodbUri);
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No existe un usuario con el email ${email}`);
  const video = await Video.findOne({ slug });
  if (!video) throw new Error(`No existe un video con el slug ${slug}`);

  if (values.quitar) {
    await Permission.deleteOne({ usuario: user._id, video: video._id });
    console.log(`✔ Permiso quitado: ${user.email} -> ${video.slug}`);
  } else {
    const expira_en = values.dias ? addDays(new Date(), Number(values.dias)) : null;
    await Permission.updateOne({ usuario: user._id, video: video._id }, { $set: { expira_en, nota: values.nota } }, { upsert: true });
    console.log(`✔ Permiso otorgado: ${user.email} -> ${video.slug}${expira_en ? ` (hasta ${expira_en.toISOString()})` : ''}`);
    if (video.acceso !== 'restringido')
      console.log('  Nota: este video es "general"; el permiso no cambia nada hasta que sea restringido.');
  }
  await disconnectDB();
} catch (err) {
  console.error(`Error: ${err.message}`);
  await disconnectDB().catch(() => {});
  process.exit(1);
}
