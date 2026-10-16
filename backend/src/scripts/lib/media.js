// Utilidades de video basadas en ffmpeg/ffprobe (deben estar instalados y en el PATH).
// Windows: `winget install Gyan.FFmpeg` · macOS: `brew install ffmpeg` · Linux: `apt install ffmpeg`
import { spawn } from 'node:child_process';
import { readFile, writeFile, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../../config/env.js';

export const MEDIA_DIR = path.join(BACKEND_ROOT, 'media');
export const VIDEOS_DIR = path.join(MEDIA_DIR, 'videos');
export const THUMBS_DIR = path.join(MEDIA_DIR, 'thumbs');
export const CATALOG_FILE = path.join(MEDIA_DIR, 'catalog.json');

export function run(cmd, args, { quiet = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => {
      stderr += d;
      if (!quiet) process.stderr.write(d);
    });
    child.on('error', (err) =>
      reject(err.code === 'ENOENT' ? new Error(`No se encontró "${cmd}". Instalá ffmpeg y verificá que esté en el PATH.`) : err),
    );
    child.on('close', (code) =>
      code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${cmd} terminó con código ${code}\n${stderr.slice(-2000)}`)),
    );
  });
}

export async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]);
  return JSON.parse(stdout);
}

/** true si el átomo "moov" está antes que "mdat" (faststart: el video empieza a reproducirse sin bajarlo entero). */
export async function hasFastStart(file) {
  const fh = await open(file, 'r');
  try {
    const { size } = await fh.stat();
    let offset = 0;
    const header = Buffer.alloc(16);
    while (offset + 8 <= size) {
      await fh.read(header, 0, 16, offset);
      let boxSize = header.readUInt32BE(0);
      const type = header.toString('latin1', 4, 8);
      if (type === 'moov') return true;
      if (type === 'mdat') return false;
      if (boxSize === 1) boxSize = Number(header.readBigUInt64BE(8));
      if (boxSize < 8) return false;
      offset += boxSize;
    }
    return false;
  } finally {
    await fh.close();
  }
}

/** Revisa que un archivo sea reproducible en todos los navegadores modernos. */
export async function checkCompatibility(file) {
  const problemas = [];
  const info = await probe(file);
  const video = info.streams.find((s) => s.codec_type === 'video');
  const audio = info.streams.find((s) => s.codec_type === 'audio');
  const ext = path.extname(file).toLowerCase();

  if (!video) problemas.push('no tiene pista de video');
  if (ext === '.mp4') {
    if (video && video.codec_name !== 'h264') problemas.push(`códec de video ${video.codec_name} (debe ser h264)`);
    if (video && video.pix_fmt !== 'yuv420p') problemas.push(`formato de píxel ${video.pix_fmt} (debe ser yuv420p)`);
    if (video && !['High', 'Main', 'Baseline', 'Constrained Baseline'].includes(video.profile))
      problemas.push(`perfil H.264 ${video.profile}`);
    if (audio && audio.codec_name !== 'aac') problemas.push(`códec de audio ${audio.codec_name} (debe ser aac)`);
    if (!(await hasFastStart(file))) problemas.push('sin faststart (moov al final del archivo)');
  } else if (ext === '.webm') {
    if (video && !['vp9', 'vp8', 'av1'].includes(video.codec_name)) problemas.push(`códec de video ${video.codec_name} (debe ser vp9)`);
    if (audio && !['opus', 'vorbis'].includes(audio.codec_name)) problemas.push(`códec de audio ${audio.codec_name} (debe ser opus)`);
  } else {
    problemas.push(`extensión ${ext} no soportada (usá .mp4 o .webm)`);
  }

  return {
    problemas,
    duracion: Math.round(Number(info.format?.duration ?? 0)),
    resolucion: video ? `${video.width}x${video.height}` : null,
    tamanio_mb: Number((Number(info.format?.size ?? 0) / 1024 / 1024).toFixed(2)),
  };
}

/** Parámetros de transcodificación a MP4 universal: H.264 High + AAC + faststart. */
export function mp4Args(output) {
  return [
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '23',
    '-profile:v',
    'high',
    '-level:v',
    '4.1',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '60',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ac',
    '2',
    '-y',
    output,
  ];
}

export function webmArgs(output, { fast = false } = {}) {
  const speed = fast ? ['-deadline', 'realtime', '-cpu-used', '8'] : ['-deadline', 'good', '-cpu-used', '4'];
  return [
    '-c:v',
    'libvpx-vp9',
    '-crf',
    '34',
    '-b:v',
    '0',
    ...speed,
    '-row-mt',
    '1',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'libopus',
    '-b:a',
    '96k',
    '-y',
    output,
  ];
}

// Valores para el atributo type="..." del <source> (H.264 High 4.1 + AAC-LC / VP9 + Opus).
export const CODECS = { mp4: 'avc1.640029, mp4a.40.2', webm: 'vp9, opus' };

export async function extractThumbnail(input, output, atSecond = 2) {
  await run('ffmpeg', [
    '-v',
    'error',
    '-ss',
    String(atSecond),
    '-i',
    input,
    '-frames:v',
    '1',
    '-vf',
    'scale=640:-2',
    '-q:v',
    '4',
    '-y',
    output,
  ]);
}

export async function readCatalog() {
  if (!existsSync(CATALOG_FILE)) return [];
  return JSON.parse(await readFile(CATALOG_FILE, 'utf8'));
}

export async function writeCatalog(items) {
  const sorted = [...items].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  await writeFile(CATALOG_FILE, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
}

export function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
