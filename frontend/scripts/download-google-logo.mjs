// Descarga el logo "G" oficial de Google para el botón "Continuar con Google".
//   npm run brand:google
// Las guías de marca de Google exigen usar el logo estándar a color, sin redibujarlo ni modificarlo:
// https://developers.google.com/identity/branding-guidelines
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_LOGO = 'https://developers.google.com/static/identity/images/g-logo.png';
const destino = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'brand', 'google-g.png');

try {
  const res = await fetch(URL_LOGO);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) throw new Error(`respuesta inesperada (${type})`);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, Buffer.from(await res.arrayBuffer()));
  console.log(`✔ Logo oficial guardado en ${path.relative(process.cwd(), destino)}`);
} catch (err) {
  console.error(`No se pudo descargar el logo (${err.message}).`);
  console.error(`Descargalo a mano desde ${URL_LOGO} y guardalo como public/brand/google-g.png`);
  process.exit(1);
}
