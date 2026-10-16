// Genera los videos de ejemplo (MP4 H.264/AAC + miniatura) y media/catalog.json.
//   npm run media:samples
// Los videos reales se agregan después con `npm run media:add` (ver docs/videos.md).
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BACKEND_ROOT } from '../config/env.js';
import { run, mp4Args, webmArgs, CODECS, extractThumbnail, writeCatalog, VIDEOS_DIR, THUMBS_DIR, checkCompatibility } from './lib/media.js';

const DURACION = 20;

export const SAMPLES = [
  {
    slug: 'seguridad-vial-en-contexto',
    modulo: 'Módulo 1 · Introducción',
    titulo: 'Seguridad vial en contexto',
    descripcion:
      'Por qué la siniestralidad vial es un problema de seguridad para las organizaciones y cómo afecta a las personas, a los bienes y a la cadena productiva.',
    acceso: 'general',
  },
  {
    slug: 'manejo-preventivo',
    modulo: 'Módulo 2 · Manejo preventivo',
    titulo: 'Manejo preventivo: estrategias, conocimiento y actitud',
    descripcion:
      'Qué significa conducir de manera preventiva: anticipar los errores propios y de los demás usuarios de la vía, con especial atención a peatones y ciclistas.',
    acceso: 'general',
  },
  {
    slug: 'conocer-advertir-prever',
    modulo: 'Módulo 3 · El método',
    titulo: 'Conocer, advertir y prever el riesgo',
    descripcion:
      'Cómo reconocer a tiempo los factores de riesgo —velocidad inadecuada, maniobras indebidas, entorno— para evaluarlos y corregirlos.',
    acceso: 'general',
  },
  {
    slug: 'normativa-y-emergencias',
    modulo: 'Módulo 4 · El método',
    titulo: 'Normativa y tácticas de emergencia',
    descripcion: 'Las reglas de tránsito y las técnicas de emergencia como base de una conducción segura y de buenas decisiones.',
    acceso: 'general',
  },
  {
    slug: 'habitos-de-conduccion-segura',
    modulo: 'Módulo 5 · Hábitos',
    titulo: 'Hábitos de conducción segura',
    descripcion:
      'Cansancio, estrés, rutina y exceso de confianza: cómo sostener el estado de alerta en cada viaje y adoptar hábitos seguros.',
    acceso: 'general',
  },
  {
    slug: 'gestion-de-riesgos-viales',
    modulo: 'Módulo 6 · Para organizaciones',
    titulo: 'Gestión de riesgos viales en la organización',
    descripcion:
      'Evaluación de factores de riesgo, análisis de rutas de servicio, protocolos de vehículos y plan de actuación post siniestro. Requiere autorización de tu organización.',
    acceso: 'restringido',
  },
];

function wrap(text, max) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max && line) {
      lines.push(line);
      line = word;
    } else {
      line = `${line} ${word}`.trim();
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

// Escapa una ruta para usarla como valor dentro de un filtergraph de ffmpeg.
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

function fontOption(weight) {
  const file = path.join(
    BACKEND_ROOT,
    '..',
    'frontend',
    'node_modules',
    '@fontsource',
    'barlow',
    'files',
    `barlow-latin-${weight}-normal.woff2`,
  );
  return existsSync(file) ? `fontfile='${esc(file)}'` : `font='Sans'`;
}

async function generate(sample, index, tmpDir) {
  const D = DURACION;
  const textFiles = {};
  const texts = {
    marca: 'S.A.C.SE.VI.',
    modulo: sample.modulo,
    titulo: wrap(sample.titulo, 32),
    nota: 'Video de ejemplo · reemplazalo por el contenido real',
  };
  for (const [k, v] of Object.entries(texts)) {
    textFiles[k] = path.join(tmpDir, `${sample.slug}-${k}.txt`);
    await writeFile(textFiles[k], v, 'utf8');
  }
  const tituloLineas = texts.titulo.split('\n').length;
  const notaY = 178 + tituloLineas * 72 + 16;

  const filter = [
    `color=c=0x0d1b2a:s=1280x720:r=30:d=${D}[bg]`,
    `color=c=0x15283d:s=1280x200:r=30:d=${D}[road]`,
    `[bg][road]overlay=0:520[b1]`,
    `color=c=0xffc531:s=1440x14:r=30:d=${D},format=rgba,geq=r='255':g='197':b='49':a='if(lt(mod(X,160),96),255,0)'[dash]`,
    `[b1][dash]overlay=x='-mod(t*260,160)':y=613[b2]`,
    `color=c=0xe8edf2:s=1280x6:r=30:d=${D}[e1]`,
    `color=c=0xe8edf2:s=1280x6:r=30:d=${D}[e2]`,
    `[b2][e1]overlay=0:532[b3]`,
    `[b3][e2]overlay=0:706[b4]`,
    [
      `[b4]drawtext=${fontOption(700)}:textfile='${esc(textFiles.marca)}':fontcolor=0xffc531:fontsize=34:x=96:y=70`,
      `drawtext=${fontOption(600)}:textfile='${esc(textFiles.modulo)}':fontcolor=0xffffff@0.78:fontsize=30:x=96:y=124`,
      `drawtext=${fontOption(700)}:textfile='${esc(textFiles.titulo)}':fontcolor=0xffffff:fontsize=60:line_spacing=12:x=96:y=178`,
      `drawtext=${fontOption(400)}:textfile='${esc(textFiles.nota)}':fontcolor=0xffffff@0.66:fontsize=26:x=96:y=${notaY}`,
      `drawtext=${fontOption(600)}:text='%{eif\\:t\\:d} s':fontcolor=0xffffff@0.5:fontsize=24:x=w-tw-96:y=76`,
      `fade=t=in:st=0:d=0.6,fade=t=out:st=${D - 0.6}:d=0.6[v]`,
    ].join(','),
    `anoisesrc=color=brown:amplitude=0.03:sample_rate=48000:d=${D},lowpass=f=400,afade=t=in:d=1,afade=t=out:st=${D - 1}:d=1[a]`,
  ].join(';');

  const out = path.join(VIDEOS_DIR, `${sample.slug}.mp4`);
  await run('ffmpeg', ['-v', 'error', '-filter_complex', filter, '-map', '[v]', '-map', '[a]', '-t', String(D), ...mp4Args(out)]);
  // Versión WebM a partir del MP4 (alternativa para navegadores sin H.264, p. ej. algunas builds de Chromium/Linux).
  const webm = path.join(VIDEOS_DIR, `${sample.slug}.webm`);
  await run('ffmpeg', ['-v', 'error', '-i', out, ...webmArgs(webm, { fast: true })]);
  const thumb = `${sample.slug}.jpg`;
  await extractThumbnail(out, path.join(THUMBS_DIR, thumb), 2);
  for (const file of [out, webm]) {
    const info = await checkCompatibility(file);
    if (info.problemas.length) throw new Error(`${file}: ${info.problemas.join(', ')}`);
  }
  const info = await checkCompatibility(out);

  return {
    slug: sample.slug,
    titulo: sample.titulo,
    descripcion: sample.descripcion,
    modulo: sample.modulo,
    orden: index + 1,
    duracion_segundos: info.duracion,
    miniatura: thumb,
    fuentes: [
      { archivo: `${sample.slug}.mp4`, tipo: 'video/mp4', codecs: CODECS.mp4 },
      { archivo: `${sample.slug}.webm`, tipo: 'video/webm', codecs: CODECS.webm },
    ],
    acceso: sample.acceso,
    publicado: true,
  };
}

async function main() {
  await mkdir(VIDEOS_DIR, { recursive: true });
  await mkdir(THUMBS_DIR, { recursive: true });
  const tmpDir = path.join(os.tmpdir(), `sacsevi-samples-${process.pid}`);
  await mkdir(tmpDir, { recursive: true });
  try {
    const catalog = [];
    for (const [i, sample] of SAMPLES.entries()) {
      process.stdout.write(`Generando ${sample.slug}.mp4... `);
      catalog.push(await generate(sample, i, tmpDir));
      process.stdout.write('ok\n');
    }
    await writeCatalog(catalog);
    console.log(`\nListo: ${catalog.length} videos en media/videos y media/catalog.json actualizado.`);
    console.log('Siguiente paso: npm run seed');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
