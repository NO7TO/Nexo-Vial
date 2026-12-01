// Propuesta para asociar los videos de la biblioteca de Bunny Stream con los módulos del curso.
// Son funciones puras: la propuesta se muestra en el panel y el admin la revisa antes de aplicarla.

const EXTENSIONES = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mpg|mpeg)$/i;

/** Para comparar títulos: sin tildes, mayúsculas, extensión ni signos. */
export function normalizarTitulo(texto = '') {
  return String(texto)
    .replace(EXTENSIONES, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Separa el número inicial del título de un video.
 * «03 - Conductores.mp4» → { numero: 3, titulo: 'Conductores' } · «Módulo 7: Luces» → { numero: 7, titulo: 'Luces' }
 */
export function parseVideoTitle(texto = '') {
  const limpio = String(texto).replace(EXTENSIONES, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const m = limpio.match(/^(?:(?:m[oó]dulo|video|clase|cap[ií]tulo|parte|tema)\s*)?(\d{1,3})(?:\s*[-–—.·:)]+\s*|\s+|$)(.*)$/i);
  if (!m) return { numero: null, titulo: limpio };
  return { numero: Number(m[1]), titulo: m[2].trim() };
}

/** Orden natural: primero los numerados (1, 2, … 10), después el resto por título. */
export function ordenarVideos(videos) {
  return [...videos].sort((a, b) => {
    const pa = parseVideoTitle(a.titulo);
    const pb = parseVideoTitle(b.titulo);
    const na = pa.numero ?? Number.POSITIVE_INFINITY;
    const nb = pb.numero ?? Number.POSITIVE_INFINITY;
    if (na !== nb) return na - nb;
    return normalizarTitulo(a.titulo).localeCompare(normalizarTitulo(b.titulo), 'es');
  });
}

/** Título para un módulo nuevo a partir del nombre del video. */
export function tituloDesdeVideo(texto = '') {
  const { numero, titulo } = parseVideoTitle(texto);
  const base = titulo || (numero !== null ? `Módulo ${numero}` : String(texto).replace(EXTENSIONES, '').trim());
  const t = base.charAt(0).toUpperCase() + base.slice(1);
  return t.length >= 3 ? t.slice(0, 140) : `Video ${t}`.trim();
}

/**
 * Propone, para cada video, a qué módulo asignarlo:
 * 1. Si el video ya está en un módulo, se conserva.
 * 2. Si el título coincide con el de un módulo sin video de Bunny (sin tildes ni número inicial).
 * 3. Si el video empieza con un número y el módulo con ese orden está libre.
 * 4. Si no, se propone crear un módulo nuevo con el nombre del video.
 * Cada módulo se propone para un solo video.
 *
 * videos: [{ bunny_id, titulo, modulo: { id } | null }] · modulos: [{ id, orden, titulo, video: { proveedor, bunny_id } }]
 */
export function proponerAsignacion(videos, modulos) {
  const usados = new Set();
  const libre = (m) => !usados.has(m.id) && !(m.video?.proveedor === 'bunny' && m.video?.bunny_id);
  const propuesta = new Map();

  // 1) Lo que ya está asignado se mantiene.
  for (const v of videos) {
    if (v.modulo?.id) {
      propuesta.set(v.bunny_id, { bunny_id: v.bunny_id, accion: 'asignar', modulo_id: v.modulo.id, motivo: 'actual' });
      usados.add(v.modulo.id);
    }
  }

  // 2) Coincidencia por título (exacta y, si no, uno contiene al otro con un único candidato).
  for (const v of videos) {
    if (propuesta.has(v.bunny_id)) continue;
    const nombre = normalizarTitulo(parseVideoTitle(v.titulo).titulo || v.titulo);
    if (!nombre) continue;
    const candidatos = modulos.filter(libre);
    let elegido = candidatos.find((m) => normalizarTitulo(m.titulo) === nombre);
    if (!elegido) {
      const parecidos = candidatos.filter((m) => {
        const t = normalizarTitulo(m.titulo);
        return t.length >= 4 && nombre.length >= 4 && (nombre.includes(t) || t.includes(nombre));
      });
      if (parecidos.length === 1) [elegido] = parecidos;
    }
    if (elegido) {
      propuesta.set(v.bunny_id, { bunny_id: v.bunny_id, accion: 'asignar', modulo_id: elegido.id, motivo: 'titulo' });
      usados.add(elegido.id);
    }
  }

  // 3) Por número inicial, si el módulo con ese orden está libre.
  for (const v of videos) {
    if (propuesta.has(v.bunny_id)) continue;
    const { numero } = parseVideoTitle(v.titulo);
    if (numero === null) continue;
    const elegido = modulos.find((m) => m.orden === numero && libre(m));
    if (elegido) {
      propuesta.set(v.bunny_id, { bunny_id: v.bunny_id, accion: 'asignar', modulo_id: elegido.id, motivo: 'numero' });
      usados.add(elegido.id);
    }
  }

  // 4) El resto: módulo nuevo con el nombre del video.
  return videos.map(
    (v) => propuesta.get(v.bunny_id) ?? { bunny_id: v.bunny_id, accion: 'crear', titulo: tituloDesdeVideo(v.titulo), motivo: 'nuevo' },
  );
}
