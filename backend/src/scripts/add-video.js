// Agrega un módulo con video LOCAL al catálogo de ejemplo: convierte el video a MP4 compatible con
// todos los navegadores (H.264 + AAC + faststart), genera la miniatura y actualiza media/catalog.json.
// Pensado para desarrollo o instalaciones sin Bunny Stream; en producción los videos se suben desde el panel.
//
//   npm run media:add -- "C:\Videos\clase1.mov" --titulo "Intersecciones" --seccion "Maniobras" --orden 6
//   Opciones: --slug, --descripcion, --seccion, --orden, --webm (agrega una versión WebM extra)
//
// Después: `npm run seed` para cargarlo en la base de datos (las preguntas se cargan desde el panel).
import { parseArgs } from 'node:util';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  run,
  mp4Args,
  webmArgs,
  CODECS,
  extractThumbnail,
  checkCompatibility,
  readCatalog,
  writeCatalog,
  slugify,
  VIDEOS_DIR,
  THUMBS_DIR,
} from './lib/media.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    titulo: { type: 'string' },
    slug: { type: 'string' },
    descripcion: { type: 'string', default: '' },
    seccion: { type: 'string', default: '' },
    orden: { type: 'string' },
    webm: { type: 'boolean', default: false },
  },
});

async function main() {
  const input = positionals[0];
  if (!input || !values.titulo) {
    console.error(
      'Uso: npm run media:add -- <archivo> --titulo "Título" [--seccion "..."] [--descripcion "..."] [--orden N] [--webm]',
    );
    process.exit(1);
  }
  if (!existsSync(input)) throw new Error(`No existe el archivo ${input}`);

  const slug = values.slug ? slugify(values.slug) : slugify(values.titulo);
  await mkdir(VIDEOS_DIR, { recursive: true });
  await mkdir(THUMBS_DIR, { recursive: true });

  const mp4 = path.join(VIDEOS_DIR, `${slug}.mp4`);
  console.log(`Convirtiendo a MP4 (H.264/AAC)... esto puede tardar.`);
  await run('ffmpeg', ['-v', 'error', '-stats', '-i', input, '-vf', "scale='min(1920,iw)':-2", ...mp4Args(mp4)], { quiet: false });

  const fuentes = [{ archivo: `${slug}.mp4`, tipo: 'video/mp4', codecs: CODECS.mp4 }];
  if (values.webm) {
    console.log('Generando versión WebM (VP9/Opus)...');
    await run(
      'ffmpeg',
      ['-v', 'error', '-stats', '-i', input, '-vf', "scale='min(1920,iw)':-2", ...webmArgs(path.join(VIDEOS_DIR, `${slug}.webm`))],
      { quiet: false },
    );
    fuentes.push({ archivo: `${slug}.webm`, tipo: 'video/webm', codecs: CODECS.webm });
  }

  const info = await checkCompatibility(mp4);
  if (info.problemas.length) throw new Error(`El MP4 generado tiene problemas: ${info.problemas.join(', ')}`);
  await extractThumbnail(mp4, path.join(THUMBS_DIR, `${slug}.jpg`), Math.min(3, Math.max(0, info.duracion - 1)));

  const catalog = await readCatalog();
  const existente = catalog.find((v) => v.slug === slug);
  const entry = {
    slug,
    orden: values.orden ? Number(values.orden) : (existente?.orden ?? catalog.length + 1),
    seccion: values.seccion || existente?.seccion || '',
    titulo: values.titulo,
    descripcion: values.descripcion || existente?.descripcion || '',
    video: { proveedor: 'local', estado: 'listo', duracion_segundos: info.duracion, miniatura: `${slug}.jpg`, fuentes },
    preguntas: existente?.preguntas ?? [],
    minimo_aprobacion: existente?.minimo_aprobacion ?? 100,
    // Sin preguntas el módulo no se puede publicar: se agregan desde el panel.
    publicado: Boolean(existente?.preguntas?.length),
  };
  await writeCatalog([...catalog.filter((v) => v.slug !== slug), entry]);

  console.log(`\n✔ ${slug}: ${info.resolucion}, ${info.duracion} s, ${info.tamanio_mb} MB`);
  console.log('Catálogo actualizado. Ejecutá `npm run seed` para cargarlo en la base de datos.');
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
