import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Curso, Modulo } from '../src/models/index.js';
import { CURSO } from '../src/content/curso.js';
import { importCourseContent, seedCourseIfEmpty } from '../src/services/catalog.service.js';
import { connectTestDb, disconnectTestDb, clearDb, createModulo, createCurso, cursoDePrueba, testConfig } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

describe('contenido del curso', () => {
  it('cada pregunta tiene entre 2 y 6 opciones y exactamente una correcta', () => {
    expect(CURSO.length).toBeGreaterThan(0);
    expect(new Set(CURSO.map((m) => m.slug)).size).toBe(CURSO.length);
    for (const m of CURSO) {
      for (const p of m.preguntas) {
        expect(p.opciones.length).toBeGreaterThanOrEqual(2);
        expect(p.opciones.length).toBeLessThanOrEqual(6);
        expect(p.opciones.filter((o) => o.correcta)).toHaveLength(1);
      }
    }
  });

  it('en una base vacía crea el primer curso y sus módulos en borrador, en orden y con sus preguntas', async () => {
    const config = testConfig({ CURSO_TITULO: 'Capacitación en Manejo Preventivo', CURSO_PRECIO: '2490' });
    const r = await seedCourseIfEmpty({ config });
    expect(r).toEqual({ creados: CURSO.length, actualizados: 0, sin_cambios: 0 });
    const cursos = await Curso.find({}).lean();
    expect(cursos).toHaveLength(1);
    expect(cursos[0]).toMatchObject({
      slug: 'capacitacion-en-manejo-preventivo',
      titulo: 'Capacitación en Manejo Preventivo',
      precio: 2490,
    });
    const modulos = await Modulo.find({}).sort({ orden: 1 }).lean();
    expect(modulos.every((m) => String(m.curso) === String(cursos[0]._id))).toBe(true);
    expect(modulos.map((m) => m.slug)).toEqual(CURSO.map((m) => m.slug));
    expect(modulos.map((m) => m.orden)).toEqual(CURSO.map((_, i) => i + 1));
    expect(modulos.every((m) => m.publicado === false && m.video.proveedor === 'ninguno')).toBe(true);
    const intro = modulos[0];
    expect(intro.preguntas[0].opciones.find((o) => o.correcta).texto).toBe('Reglamento Nacional de Circulación Vial');

    // Si ya hay módulos, no vuelve a cargar nada.
    expect(await seedCourseIfEmpty({ config })).toBeNull();
    expect(await Curso.countDocuments({})).toBe(1);
  });

  it('importar de nuevo no duplica; con «actualizar» conserva video, publicación e ids de preguntas', async () => {
    await createModulo({ orden: 1, titulo: 'Módulo propio' });
    const curso = await cursoDePrueba();
    const primero = await importCourseContent({ curso });
    expect(primero.creados).toBe(CURSO.length);
    const intro = await Modulo.findOne({ slug: CURSO[0].slug });
    expect(intro.orden).toBe(2);

    // Simula que se le subió el video y se publicó desde el panel.
    intro.video = { proveedor: 'local', estado: 'listo', fuentes: [{ archivo: 'clip.mp4' }] };
    intro.publicado = true;
    await intro.save();
    const idPregunta = String(intro.preguntas[0]._id);

    expect(await importCourseContent({ curso })).toMatchObject({ creados: 0, sin_cambios: CURSO.length });
    // Tampoco duplica en otro curso: los módulos se identifican por slug y quedan en su curso.
    expect(await importCourseContent({ curso: await createCurso() })).toMatchObject({ creados: 0, sin_cambios: CURSO.length });

    const contenido = CURSO.map((m, i) => (i === 0 ? { ...m, titulo: 'Introducción a la normativa' } : m));
    const r = await importCourseContent({ curso, actualizar: true, contenido });
    expect(r).toMatchObject({ creados: 0, actualizados: CURSO.length });
    const actualizado = await Modulo.findOne({ slug: CURSO[0].slug }).lean();
    expect(actualizado).toMatchObject({ titulo: 'Introducción a la normativa', publicado: true, video: { proveedor: 'local' } });
    expect(String(actualizado.preguntas[0]._id)).toBe(idPregunta);
    expect(await Modulo.countDocuments({})).toBe(CURSO.length + 1);
    expect(await Modulo.countDocuments({ curso: curso._id })).toBe(CURSO.length + 1);
  });

  it('en otro curso, los módulos nuevos se numeran desde 1', async () => {
    await createModulo({ orden: 1 });
    const otro = await createCurso({ titulo: 'Manejo defensivo' });
    const contenido = [
      { ...CURSO[0], slug: 'defensivo-1' },
      { ...CURSO[1], slug: 'defensivo-2' },
    ];
    expect(await importCourseContent({ curso: otro, contenido })).toMatchObject({ creados: 2 });
    const modulos = await Modulo.find({ curso: otro._id }).sort({ orden: 1 }).lean();
    expect(modulos.map((m) => [m.slug, m.orden])).toEqual([
      ['defensivo-1', 1],
      ['defensivo-2', 2],
    ]);
    await expect(importCourseContent({ contenido })).rejects.toThrow(/necesita el curso/);
  });
});
