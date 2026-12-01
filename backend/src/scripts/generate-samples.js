// Genera los videos de ejemplo de Nexo Vial (MP4 H.264/AAC + WebM + miniatura) y media/catalog.json
// con los módulos y sus preguntas. Sirven para probar la plataforma en desarrollo.
//   npm run media:samples
// En producción los videos se suben a Bunny Stream desde el panel (ver docs/videos.md).
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BACKEND_ROOT } from '../config/env.js';
import { run, mp4Args, webmArgs, CODECS, extractThumbnail, writeCatalog, VIDEOS_DIR, THUMBS_DIR, checkCompatibility } from './lib/media.js';
import { SAMPLES } from './lib/samples.js';

const DURACION = 20;
const LOGO = path.join(BACKEND_ROOT, '..', 'frontend', 'public', 'brand', 'logo-horizontal-blanco-total.png');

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
// Montserrat si está instalada (fontconfig); si no, la sans-serif del sistema.
const font = (style) => `font='Montserrat\\:style=${style}'`;

async function generate(sample, index, tmpDir) {
  const D = DURACION;
  const textFiles = {};
  const texts = {
    modulo: `Módulo ${index + 1} · ${sample.seccion}`,
    titulo: wrap(sample.titulo, 30),
    nota: 'Video de ejemplo · reemplazalo por el contenido real',
  };
  for (const [k, v] of Object.entries(texts)) {
    textFiles[k] = path.join(tmpDir, `${sample.slug}-${k}.txt`);
    await writeFile(textFiles[k], v, 'utf8');
  }
  const tituloLineas = texts.titulo.split('\n').length;
  const notaY = 236 + tituloLineas * 70 + 18;
  const conLogo = existsSync(LOGO);

  const filter = [
    // Fondo con el degradé de la marca (azul → turquesa) y una ruta con líneas blancas que avanzan.
    `gradients=s=1280x720:r=30:d=${D}:c0=0x0F3F81:c1=0x02B5B9:x0=0:y0=0:x1=1280:y1=720:n=2:speed=0.0001[bg]`,
    `color=c=0x012A67:s=1280x170:r=30:d=${D}[road]`,
    `[bg][road]overlay=0:550[b1]`,
    `color=c=white:s=1440x10:r=30:d=${D},format=rgba,geq=r='255':g='255':b='255':a='if(lt(mod(X,150),84),235,0)'[dash]`,
    `[b1][dash]overlay=x='-mod(t*240,150)':y=630[b2]`,
    `color=c=0x01AAA5:s=1280x6:r=30:d=${D}[e1]`,
    `[b2][e1]overlay=0:550[b3]`,
    ...(conLogo ? [`movie='${esc(LOGO)}',scale=-1:56[logo]`, `[b3][logo]overlay=96:64[b4]`] : [`[b3]null[b4]`]),
    [
      `[b4]drawtext=${font('SemiBold')}:textfile='${esc(textFiles.modulo)}':fontcolor=0xffffff@0.85:fontsize=30:x=96:y=176`,
      `drawtext=${font('Bold')}:textfile='${esc(textFiles.titulo)}':fontcolor=0xffffff:fontsize=56:line_spacing=14:x=96:y=236`,
      `drawtext=${font('Medium')}:textfile='${esc(textFiles.nota)}':fontcolor=0xffffff@0.75:fontsize=24:x=96:y=${notaY}`,
      `drawtext=${font('SemiBold')}:text='%{eif\\:t\\:d} s':fontcolor=0xffffff@0.6:fontsize=24:x=w-tw-96:y=80`,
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
    orden: index + 1,
    seccion: sample.seccion,
    titulo: sample.titulo,
    descripcion: sample.descripcion,
    video: {
      proveedor: 'local',
      estado: 'listo',
      duracion_segundos: info.duracion,
      miniatura: thumb,
      fuentes: [
        { archivo: `${sample.slug}.mp4`, tipo: 'video/mp4', codecs: CODECS.mp4 },
        { archivo: `${sample.slug}.webm`, tipo: 'video/webm', codecs: CODECS.webm },
      ],
    },
    preguntas: sample.preguntas,
    minimo_aprobacion: 100,
    publicado: true,
  };
}

async function main() {
  await mkdir(VIDEOS_DIR, { recursive: true });
  await mkdir(THUMBS_DIR, { recursive: true });
  const tmpDir = path.join(os.tmpdir(), `nexovial-samples-${process.pid}`);
  await mkdir(tmpDir, { recursive: true });
  try {
    const catalog = [];
    for (const [i, sample] of SAMPLES.entries()) {
      process.stdout.write(`Generando ${sample.slug}.mp4... `);
      catalog.push(await generate(sample, i, tmpDir));
      process.stdout.write('ok\n');
    }
    await writeCatalog(catalog);
    console.log(`\nListo: ${catalog.length} módulos de ejemplo en media/videos y media/catalog.json actualizado.`);
    console.log('Siguiente paso: npm run seed');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
