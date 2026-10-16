// Verifica que todos los videos del catálogo existan y sean compatibles con los navegadores modernos.
//   npm run media:check
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readCatalog, checkCompatibility, VIDEOS_DIR, THUMBS_DIR } from './lib/media.js';

const catalog = await readCatalog();
let errores = 0;

for (const video of catalog) {
  for (const fuente of video.fuentes ?? []) {
    const file = path.join(VIDEOS_DIR, fuente.archivo);
    if (!existsSync(file)) {
      console.log(`✖ ${video.slug}: falta ${fuente.archivo}`);
      errores++;
      continue;
    }
    const r = await checkCompatibility(file);
    if (r.problemas.length) {
      console.log(`✖ ${video.slug} (${fuente.archivo}): ${r.problemas.join('; ')}`);
      errores++;
    } else {
      console.log(`✔ ${video.slug} (${fuente.archivo}): ${r.resolucion}, ${r.duracion} s, ${r.tamanio_mb} MB`);
    }
  }
  if (video.miniatura && !/^https?:/.test(video.miniatura) && !existsSync(path.join(THUMBS_DIR, video.miniatura))) {
    console.log(`⚠ ${video.slug}: falta la miniatura ${video.miniatura}`);
  }
}

console.log(errores ? `\n${errores} problema(s) encontrados.` : `\nTodo OK: ${catalog.length} videos compatibles.`);
process.exit(errores ? 1 : 0);
