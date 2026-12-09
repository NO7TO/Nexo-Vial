import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Acceso, Cupo, Curso, Modulo, Progreso, User, Pago, Vinculo } from '../src/models/index.js';
import { createBunnyService } from '../src/services/bunny.service.js';
import { addDays } from '../src/utils/dates.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  testConfig,
  createModulo,
  createCurso,
  cursoDePrueba,
  createUser,
  darAcceso,
  agentAs,
  pregunta,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const { app, config } = makeApp();
const comoEditor = async () => agentAs(app, config, await createUser({ rol: 'editor', acceso: false }));
const comoAdmin = async () => agentAs(app, config, await createUser({ rol: 'admin', acceso: false }));

const preguntasForm = [
  {
    enunciado: '¿Qué se ajusta antes de arrancar?',
    opciones: [{ texto: 'Espejos, asiento y cinto', correcta: true }, { texto: 'La radio' }],
    explicacion: 'Preconducción.',
  },
  { enunciado: '¿A cuántas RPM se cambia?', opciones: [{ texto: '1000' }, { texto: '2000 a 2500', correcta: true }, { texto: '4000' }] },
];

describe('permisos del panel', () => {
  it('sin sesión 401, alumno e instructor (escuela) 403, editor y admin 200', async () => {
    await cursoDePrueba();
    expect((await request(app).get('/api/panel/modulos')).status).toBe(401);
    const alumno = await createUser();
    expect((await agentAs(app, config, alumno).get('/api/panel/modulos')).status).toBe(403);
    const escuela = await createUser({ rol: 'instructor', acceso: false });
    expect((await agentAs(app, config, escuela).get('/api/panel/modulos')).status).toBe(403);
    expect((await agentAs(app, config, escuela).get('/api/panel/alumnos')).status).toBe(403);
    for (const rol of ['editor', 'admin']) {
      const u = await createUser({ rol, acceso: false });
      expect((await agentAs(app, config, u).get('/api/panel/modulos')).status).toBe(200);
    }
  });

  it('usuarios, pagos y la edición de cursos son solo para admins', async () => {
    const curso = await cursoDePrueba();
    const editor = await comoEditor();
    for (const path of ['/api/panel/usuarios', '/api/panel/pagos']) {
      expect((await editor.get(path)).status).toBe(403);
    }
    expect((await editor.post('/api/panel/cursos').send({ titulo: 'Nuevo curso' })).status).toBe(403);
    expect((await editor.patch(`/api/panel/cursos/${curso.id}`).send({ titulo: 'Otro nombre' })).status).toBe(403);
    expect((await editor.delete(`/api/panel/cursos/${curso.id}`)).status).toBe(403);
    // Pueden ver la lista (para elegir el curso de los módulos).
    expect((await editor.get('/api/panel/cursos')).status).toBe(200);
    const resumen = await editor.get('/api/panel/resumen');
    expect(resumen.body.resumen).not.toHaveProperty('pagos_30_dias');
  });
});

describe('cursos', () => {
  it('un admin crea cursos (en borrador), los renombra, les pone precio y los publica', async () => {
    const admin = await comoAdmin();
    const creado = await admin.post('/api/panel/cursos').send({ titulo: 'Manejo defensivo', precio: 1990, dias_acceso: 60 });
    expect(creado.status).toBe(201);
    expect(creado.body.curso).toMatchObject({
      slug: 'manejo-defensivo',
      titulo: 'Manejo defensivo',
      precio: 1990,
      moneda: 'UYU',
      dias_acceso: 60,
      gratis: false,
      publicado: false,
      orden: 1,
    });
    const id = creado.body.curso.id;
    expect((await request(app).get('/api/cursos')).body.cursos).toEqual([]);

    // Mismo título: otra dirección.
    const repetido = await admin.post('/api/panel/cursos').send({ titulo: 'Manejo defensivo' });
    expect(repetido.body.curso).toMatchObject({ slug: 'manejo-defensivo-2', orden: 2 });

    // Cambiar el nombre no cambia la dirección (los enlaces compartidos siguen andando).
    const renombrado = await admin
      .patch(`/api/panel/cursos/${id}`)
      .send({ titulo: 'Manejo defensivo avanzado', descripcion: 'Para conductores con experiencia.', publicado: true });
    expect(renombrado.status).toBe(200);
    expect(renombrado.body.curso).toMatchObject({ titulo: 'Manejo defensivo avanzado', slug: 'manejo-defensivo', publicado: true });
    const catalogo = (await request(app).get('/api/cursos')).body.cursos;
    expect(catalogo.map((c) => [c.titulo, c.descripcion])).toEqual([['Manejo defensivo avanzado', 'Para conductores con experiencia.']]);

    // La dirección se cambia aparte y no puede repetirse.
    const conSlug = await admin.patch(`/api/panel/cursos/${id}`).send({ slug: 'defensivo-avanzado' });
    expect(conSlug.body.curso.slug).toBe('defensivo-avanzado');
    expect((await request(app).get('/api/cursos/defensivo-avanzado')).status).toBe(200);
    const enUso = await admin.patch(`/api/panel/cursos/${id}`).send({ slug: 'manejo-defensivo-2' });
    expect(enUso.status).toBe(409);
    expect(enUso.body.error.code).toBe('slug_en_uso');
    expect((await admin.patch(`/api/panel/cursos/${id}`).send({ slug: 'Con Espacios' })).status).toBe(400);
    expect((await admin.patch(`/api/panel/cursos/${id}`).send({ moneda: 'EUR' })).status).toBe(400);
    expect((await admin.patch(`/api/panel/cursos/${id}`).send({ precio: -1 })).status).toBe(400);

    // Gratis: se cursa sin comprar.
    const gratis = await admin.patch(`/api/panel/cursos/${id}`).send({ gratis: true });
    expect(gratis.body.curso.gratis).toBe(true);
    expect((await request(app).get('/api/cursos/defensivo-avanzado')).body.curso).toMatchObject({ gratis: true, pagos_habilitados: false });
  });

  it('lista los cursos con sus módulos y alumnos, y cambia el orden', async () => {
    const primero = await cursoDePrueba();
    await createModulo();
    await createModulo({ publicado: false });
    await createUser();
    await createUser({ dias: -5 });
    const segundo = await createCurso({ titulo: 'Segundo' });
    const admin = await comoAdmin();

    const lista = await admin.get('/api/panel/cursos');
    expect(lista.body.cursos.map((c) => [c.titulo, c.modulos, c.modulos_publicados, c.accesos_vigentes])).toEqual([
      ['Curso de prueba', 2, 1, 1],
      ['Segundo', 0, 0, 0],
    ]);
    expect(lista.body.mercadopago).toMatchObject({ habilitado: false });
    const detalle = await admin.get(`/api/panel/cursos/${primero.id}`);
    expect(detalle.body.curso).toMatchObject({ modulos: 2, modulos_publicados: 1, accesos_vigentes: 1, pagos: 0 });

    const orden = await admin.post('/api/panel/cursos/orden').send({ ids: [segundo.id, primero.id] });
    expect(orden.body.cursos.map((c) => [c.titulo, c.orden])).toEqual([
      ['Segundo', 1],
      ['Curso de prueba', 2],
    ]);
    expect((await admin.post('/api/panel/cursos/orden').send({ ids: [segundo.id] })).status).toBe(400);
  });

  it('solo se elimina un curso vacío y sin alumnos ni pagos', async () => {
    const admin = await comoAdmin();
    const conModulos = await cursoDePrueba();
    const modulo = await createModulo();
    const conAlumnos = await createCurso();
    await createUser({ curso: conAlumnos });
    const vacio = await createCurso();

    expect((await admin.delete(`/api/panel/cursos/${conModulos.id}`)).body.error.code).toBe('curso_con_modulos');
    expect((await admin.delete(`/api/panel/cursos/${conAlumnos.id}`)).body.error.code).toBe('curso_con_alumnos');
    expect((await admin.delete(`/api/panel/cursos/${vacio.id}`)).status).toBe(204);
    expect(await Curso.exists({ _id: vacio._id })).toBeNull();

    // Moviendo sus módulos a otro curso, el primero queda vacío y se puede eliminar.
    await admin.patch(`/api/panel/modulos/${modulo.id}`).send({ curso: conAlumnos.id });
    expect((await admin.delete(`/api/panel/cursos/${conModulos.id}`)).status).toBe(204);
    expect((await admin.get('/api/panel/cursos')).body.cursos.map((c) => c.orden)).toEqual([1]);
  });

  it('una compra que se inició y nunca se pagó no impide eliminar el curso; un cobro real o cupos, sí', async () => {
    const admin = await comoAdmin();
    const alumno = await createUser({ acceso: false });
    const pago = (curso, data = {}) =>
      Pago.create({ usuario: alumno._id, curso: curso._id, concepto: curso.titulo, monto: 1500, moneda: 'UYU', dias_acceso: 30, ...data });

    // Alguien tocó «Comprar» y no pagó (y otra compra fue rechazada): se puede eliminar, y esos registros se van con el curso.
    const sinCompletar = await createCurso();
    await pago(sinCompletar);
    await pago(sinCompletar, { estado: 'rechazado', payment_id: '111' });
    const detalle = (await admin.get(`/api/panel/cursos/${sinCompletar.id}`)).body.curso;
    expect(detalle.eliminacion).toEqual({ posible: true, code: null, motivo: null, pagos_sin_completar: 2 });
    expect((await admin.delete(`/api/panel/cursos/${sinCompletar.id}`)).status).toBe(204);
    expect(await Pago.countDocuments({ curso: sinCompletar._id })).toBe(0);

    // Un pago en efectivo que Mercado Pago todavía puede acreditar, o uno aprobado: no se elimina.
    for (const datos of [
      { estado: 'pendiente', payment_id: '222' },
      { estado: 'aprobado', payment_id: '333' },
    ]) {
      const conPago = await createCurso();
      await pago(conPago, datos);
      const r = await admin.delete(`/api/panel/cursos/${conPago.id}`);
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('curso_con_pagos');
      expect((await admin.get(`/api/panel/cursos/${conPago.id}`)).body.curso.eliminacion).toMatchObject({
        posible: false,
        code: 'curso_con_pagos',
      });
    }

    // Cupos de un instructor sin usar: tampoco.
    const conCupos = await createCurso();
    const escuela = await createUser({ rol: 'instructor', acceso: false });
    await admin.post(`/api/panel/usuarios/${escuela.id}/cupos`).send({ curso: conCupos.id, accion: 'agregar', cantidad: 2 });
    expect((await admin.delete(`/api/panel/cursos/${conCupos.id}`)).body.error.code).toBe('curso_con_cupos');
  });
});

describe('módulos y preguntas', () => {
  it('crea, edita preguntas (conservando ids) y publica solo cuando está completo', async () => {
    const editor = await comoEditor();
    const curso = await cursoDePrueba();
    await createModulo({ orden: 1 });

    expect((await editor.post('/api/panel/modulos').send({ titulo: 'Sin curso' })).status).toBe(400);
    const creado = await editor.post('/api/panel/modulos').send({ curso: curso.id, titulo: 'Estacionamiento', seccion: 'Maniobras' });
    expect(creado.status).toBe(201);
    expect(creado.body.modulo).toMatchObject({
      orden: 2,
      curso: curso.id,
      publicado: false,
      faltantes: ['un video listo para reproducir'],
    });
    const id = creado.body.modulo.id;

    const conPreguntas = await editor.patch(`/api/panel/modulos/${id}`).send({ preguntas: preguntasForm, minimo_aprobacion: 80 });
    expect(conPreguntas.status).toBe(200);
    const p0 = conPreguntas.body.modulo.preguntas[0];
    expect(p0.opciones.map((o) => o.correcta)).toEqual([true, false]);
    expect(conPreguntas.body.modulo.minimo_aprobacion).toBe(80);

    // Editar el texto conserva los ids (los intentos de los alumnos los referencian).
    const editado = await editor.patch(`/api/panel/modulos/${id}`).send({
      preguntas: [{ ...preguntasForm[0], id: p0.id, enunciado: 'Antes de arrancar, ¿qué se ajusta?', opciones: p0.opciones }],
    });
    expect(editado.body.modulo.preguntas).toHaveLength(1);
    expect(editado.body.modulo.preguntas[0]).toMatchObject({ id: p0.id, enunciado: 'Antes de arrancar, ¿qué se ajusta?' });
    expect(editado.body.modulo.preguntas[0].opciones[0].id).toBe(p0.opciones[0].id);

    const sinVideo = await editor.patch(`/api/panel/modulos/${id}`).send({ publicado: true });
    expect(sinVideo.status).toBe(409);
    expect(sinVideo.body.error.code).toBe('modulo_incompleto');

    await Modulo.updateOne({ _id: id }, { $set: { video: { proveedor: 'local', estado: 'listo', fuentes: [{ archivo: 'clip.mp4' }] } } });
    const publicado = await editor.patch(`/api/panel/modulos/${id}`).send({ publicado: true });
    expect(publicado.body.modulo).toMatchObject({ publicado: true, faltantes: [] });
  });

  it('valida que cada pregunta tenga exactamente una opción correcta', async () => {
    const editor = await comoEditor();
    const m = await createModulo();
    const dos = await editor.patch(`/api/panel/modulos/${m.id}`).send({
      preguntas: [
        {
          enunciado: '¿Cuál?',
          opciones: [
            { texto: 'A', correcta: true },
            { texto: 'B', correcta: true },
          ],
        },
      ],
    });
    expect(dos.status).toBe(400);
    const una = await editor
      .patch(`/api/panel/modulos/${m.id}`)
      .send({ preguntas: [{ enunciado: '¿Cuál?', opciones: [{ texto: 'A', correcta: true }] }] });
    expect(una.status).toBe(400);
  });

  it('lista y reordena los módulos de cada curso por separado', async () => {
    const editor = await comoEditor();
    const curso = await cursoDePrueba();
    const [a, b, c] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 }), await createModulo({ orden: 3 })];
    const otro = await createCurso({ titulo: 'Otro curso' });
    const x = await createModulo({ curso: otro._id, orden: 1 });

    const lista = await editor.get('/api/panel/modulos');
    expect(lista.body.curso).toMatchObject({ id: curso.id, titulo: 'Curso de prueba' });
    expect(lista.body.cursos.map((k) => k.titulo)).toEqual(['Curso de prueba', 'Otro curso']);
    expect(lista.body.modulos.map((m) => m.id)).toEqual([a.id, b.id, c.id]);
    const delOtro = await editor.get(`/api/panel/modulos?curso=${otro.id}`);
    expect(delOtro.body.modulos.map((m) => m.id)).toEqual([x.id]);

    const res = await editor.post('/api/panel/modulos/orden').send({ curso: curso.id, ids: [c.id, a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.modulos.map((m) => [m.id, m.orden])).toEqual([
      [c.id, 1],
      [a.id, 2],
      [b.id, 3],
    ]);
    expect((await editor.post('/api/panel/modulos/orden').send({ curso: curso.id, ids: [c.id, a.id] })).status).toBe(400);
    // Un módulo de otro curso no se puede mezclar.
    expect((await editor.post('/api/panel/modulos/orden').send({ curso: curso.id, ids: [c.id, a.id, b.id, x.id] })).status).toBe(400);
  });

  it('mueve un módulo a otro curso: queda al final y el curso de origen se renumera', async () => {
    const editor = await comoEditor();
    const [a, b, c] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 }), await createModulo({ orden: 3 })];
    const otro = await createCurso();
    await createModulo({ curso: otro._id, orden: 1 });

    const movido = await editor.patch(`/api/panel/modulos/${b.id}`).send({ curso: otro.id });
    expect(movido.status).toBe(200);
    expect(movido.body.modulo).toMatchObject({ curso: otro.id, orden: 2 });
    expect((await Modulo.findById(a.id)).orden).toBe(1);
    expect((await Modulo.findById(c.id)).orden).toBe(2);
    expect((await editor.patch(`/api/panel/modulos/${b.id}`).send({ curso: '0123456789abcdef01234567' })).status).toBe(404);
  });

  it('sin cursos, la lista de módulos viene vacía', async () => {
    const editor = await comoEditor();
    expect((await editor.get('/api/panel/modulos')).body).toMatchObject({ curso: null, cursos: [], modulos: [] });
  });

  it('solo un admin elimina módulos; se borra el avance y se renumera su curso', async () => {
    const [a, b] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 })];
    const alumno = await createUser();
    await Progreso.create({ usuario: alumno._id, modulo: a._id, aprobado_en: new Date() });
    const editor = await comoEditor();
    expect((await editor.delete(`/api/panel/modulos/${a.id}`)).status).toBe(403);
    const admin = await comoAdmin();
    expect((await admin.delete(`/api/panel/modulos/${a.id}`)).status).toBe(204);
    expect(await Progreso.countDocuments()).toBe(0);
    expect((await Modulo.findById(b.id)).orden).toBe(1);
  });
});

describe('videos con Bunny Stream', () => {
  function fakeBunnyFetch() {
    const calls = [];
    const videos = new Map();
    const fetchImpl = async (url, opts = {}) => {
      calls.push({ url, method: opts.method ?? 'GET', headers: opts.headers, body: opts.body });
      const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
      if (opts.method === 'POST' && url.endsWith('/videos')) {
        const guid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
        videos.set(guid, { guid, title: JSON.parse(opts.body).title, status: 0, length: 0 });
        return json(videos.get(guid));
      }
      const match = url.match(/\/videos\/([a-f0-9-]{36})$/);
      if (match) return videos.has(match[1]) ? json(videos.get(match[1])) : json({ message: 'not found' }, 404);
      if (url.includes('/videos?')) return json({ totalItems: videos.size, items: [...videos.values()] });
      return json({}, 404);
    };
    return { fetchImpl, calls, videos };
  }

  const env = {
    BUNNY_LIBRARY_ID: '777',
    BUNNY_API_KEY: 'clave-api',
    BUNNY_CDN_HOSTNAME: 'vz-test.b-cdn.net',
    BUNNY_WEBHOOK_SECRET: 'read-only',
  };

  it('subida desde el panel: crea el video, firma la subida y sincroniza el estado', async () => {
    const fake = fakeBunnyFetch();
    const cfg = testConfig(env);
    const { app: appB } = makeApp(env, { bunny: createBunnyService(cfg, { fetchImpl: fake.fetchImpl }) });
    const editor = agentAs(appB, cfg, await createUser({ rol: 'editor', acceso: false }));
    const m = await createModulo({ orden: 3, titulo: 'Marcha atrás', video: { proveedor: 'ninguno' }, publicado: false });

    const subida = await editor.post(`/api/panel/modulos/${m.id}/video/subida`);
    expect(subida.status).toBe(201);
    expect(subida.body.subida.endpoint).toBe('https://video.bunnycdn.com/tusupload');
    expect(subida.body.subida.headers).toMatchObject({ VideoId: subida.body.bunny_id, LibraryId: '777' });
    expect(JSON.stringify(subida.body)).not.toContain('clave-api');
    expect(fake.calls[0].headers.AccessKey).toBe('clave-api');
    expect(JSON.parse(fake.calls[0].body).title).toBe('03 · Marcha atrás');
    expect((await Modulo.findById(m.id)).video).toMatchObject({ proveedor: 'bunny', estado: 'subiendo' });

    // Bunny terminó de codificar.
    Object.assign(fake.videos.get(subida.body.bunny_id), { status: 4, length: 612.4, thumbnailFileName: 'thumbnail.jpg' });
    const sync = await editor.post(`/api/panel/modulos/${m.id}/video/sincronizar`);
    expect(sync.body.modulo.video).toMatchObject({
      estado: 'listo',
      duracion_segundos: 612,
      listo: true,
      miniatura_url: `https://vz-test.b-cdn.net/${subida.body.bunny_id}/thumbnail.jpg`,
    });
  });

  it('webhook de Bunny: verifica la firma y actualiza el estado consultando la API', async () => {
    const fake = fakeBunnyFetch();
    const cfg = testConfig(env);
    const { app: appB } = makeApp(env, { bunny: createBunnyService(cfg, { fetchImpl: fake.fetchImpl }) });
    const guid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    fake.videos.set(guid, { guid, status: 4, length: 300 });
    const m = await createModulo({ video: { proveedor: 'bunny', bunny_id: guid, estado: 'procesando' }, publicado: false });

    const body = JSON.stringify({ VideoLibraryId: 777, VideoGuid: guid, Status: 3 });
    const crypto = await import('node:crypto');
    const firma = crypto.createHmac('sha256', 'read-only').update(body).digest('hex');

    const mala = await request(appB)
      .post('/api/webhooks/bunny')
      .set('Content-Type', 'application/json')
      .set('X-BunnyStream-Signature', 'x'.repeat(64))
      .send(body);
    expect(mala.status).toBe(401);

    const ok = await request(appB)
      .post('/api/webhooks/bunny')
      .set('Content-Type', 'application/json')
      .set('X-BunnyStream-Signature', firma)
      .send(body);
    expect(ok.status).toBe(200);
    await expect.poll(async () => (await Modulo.findById(m.id)).video.estado).toBe('listo');
    expect((await Modulo.findById(m.id)).video.duracion_segundos).toBe(300);
  });

  it('asigna toda la biblioteca a un curso de una vez (propuesta revisable) y publica los listos', async () => {
    const fake = fakeBunnyFetch();
    const g = (n) => `aaaaaaaa-bbbb-cccc-dddd-${String(n).padStart(12, '0')}`;
    fake.videos.set(g(1), { guid: g(1), title: '01 Introducción.mp4', status: 4, length: 120, thumbnailFileName: 'thumbnail.jpg' });
    fake.videos.set(g(2), { guid: g(2), title: '02 Vía pública.mp4', status: 4, length: 95 });
    fake.videos.set(g(3), { guid: g(3), title: '12 Estacionamiento.mp4', status: 2, length: 0 });
    fake.videos.set(g(4), { guid: g(4), title: '01 Defensivo.mp4', status: 4, length: 80 });
    const cfg = testConfig(env);
    const { app: appB } = makeApp(env, { bunny: createBunnyService(cfg, { fetchImpl: fake.fetchImpl }) });
    const editor = agentAs(appB, cfg, await createUser({ rol: 'editor', acceso: false }));
    const curso = await cursoDePrueba();
    const intro = await createModulo({ orden: 1, titulo: 'Introducción', video: { proveedor: 'ninguno' }, publicado: false });
    const via = await createModulo({ orden: 2, titulo: 'Vía pública', video: { proveedor: 'ninguno' }, publicado: false, preguntas: [] });
    // Un video que ya está en otro curso no se propone para este.
    const otro = await createCurso({ titulo: 'Manejo defensivo' });
    const defensivo = await createModulo({
      curso: otro._id,
      orden: 1,
      titulo: 'Defensivo',
      video: { proveedor: 'bunny', bunny_id: g(4), estado: 'listo', duracion_segundos: 80 },
    });

    const propuesta = await editor.get(`/api/panel/bunny/asignacion?curso=${curso.id}`);
    expect(propuesta.status).toBe(200);
    expect(propuesta.body.curso).toMatchObject({ id: curso.id });
    expect(propuesta.body.videos.map((v) => v.titulo)).toEqual([
      '01 Defensivo.mp4',
      '01 Introducción.mp4',
      '02 Vía pública.mp4',
      '12 Estacionamiento.mp4',
    ]);
    expect(propuesta.body.videos[0].modulo).toMatchObject({
      id: defensivo.id,
      en_este_curso: false,
      curso: { titulo: 'Manejo defensivo' },
    });
    expect(propuesta.body.modulos.map((m) => m.id)).toEqual([intro.id, via.id]);
    expect(propuesta.body.propuesta).toEqual([
      { bunny_id: g(4), accion: 'ninguna', motivo: 'otro_curso' },
      { bunny_id: g(1), accion: 'asignar', modulo_id: intro.id, motivo: 'titulo' },
      { bunny_id: g(2), accion: 'asignar', modulo_id: via.id, motivo: 'titulo' },
      { bunny_id: g(3), accion: 'crear', titulo: 'Estacionamiento', motivo: 'nuevo' },
    ]);

    // Un video repetido se rechaza sin escribir nada.
    const p = propuesta.body.propuesta;
    const repetida = await editor
      .post('/api/panel/bunny/asignacion')
      .send({ curso: curso.id, asignaciones: [p[1], { ...p[1], modulo_id: via.id }] });
    expect(repetida.status).toBe(400);
    expect((await Modulo.findById(intro.id)).video.proveedor).toBe('ninguno');
    // Tampoco se asigna a un módulo de otro curso.
    const ajeno = await editor
      .post('/api/panel/bunny/asignacion')
      .send({ curso: curso.id, asignaciones: [{ ...p[1], modulo_id: defensivo.id }] });
    expect(ajeno.status).toBe(404);
    expect((await editor.post('/api/panel/bunny/asignacion').send({ asignaciones: p })).status).toBe(400);

    const aplicada = await editor.post('/api/panel/bunny/asignacion').send({ curso: curso.id, asignaciones: p });
    expect(aplicada.body).toEqual({ asignados: 3, creados: 1, omitidos: 1 });
    expect((await Modulo.findById(intro.id)).video).toMatchObject({
      proveedor: 'bunny',
      bunny_id: g(1),
      estado: 'listo',
      duracion_segundos: 120,
    });
    const nuevo = await Modulo.findOne({ titulo: 'Estacionamiento' }).lean();
    expect(nuevo).toMatchObject({ orden: 3, publicado: false, video: { bunny_id: g(3), estado: 'procesando' } });
    expect(String(nuevo.curso)).toBe(curso.id);
    expect((await Modulo.findById(defensivo.id)).video.bunny_id).toBe(g(4));

    // Volver a pedir la propuesta conserva lo asignado.
    const otra = await editor.get(`/api/panel/bunny/asignacion?curso=${curso.id}`);
    expect(otra.body.propuesta.map((x) => x.motivo)).toEqual(['otro_curso', 'actual', 'actual', 'actual']);

    // Publicar los listos de este curso: el que sigue procesándose queda en borrador.
    await createModulo({ curso: otro._id, orden: 2, publicado: false });
    const publicar = await editor.post('/api/panel/modulos/publicar-listos').send({ curso: curso.id });
    expect(publicar.body).toEqual({ publicados: 2 });
    expect((await Modulo.findById(nuevo._id)).publicado).toBe(false);
    expect(await Modulo.countDocuments({ curso: otro._id, publicado: false })).toBe(1);
  });

  it('sin claves de Bunny, la subida avisa que falta configurarlo', async () => {
    const editor = await comoEditor();
    const m = await createModulo();
    const res = await editor.post(`/api/panel/modulos/${m.id}/video/subida`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('bunny_no_configurado');
  });
});

describe('alumnos y su avance', () => {
  it('lista los alumnos de cada curso con su acceso, sus módulos aprobados y el detalle de intentos', async () => {
    const curso = await cursoDePrueba();
    const [m1, m2] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 })];
    const otro = await createCurso({ titulo: 'Manejo defensivo' });
    const d1 = await createModulo({ curso: otro._id, orden: 1 });
    const lucia = await createUser({ nombre: 'Lucía' });
    await darAcceso(lucia, { curso: otro, dias: -3 });
    await createUser({ nombre: 'Martín', acceso: false });
    const pedro = await createUser({ nombre: 'Pedro', curso: otro });
    await createUser({ rol: 'editor', nombre: 'Editora', acceso: false });
    await Progreso.create({
      usuario: lucia._id,
      modulo: m1._id,
      aprobado_en: new Date(),
      intentos: [
        { fecha: addDays(new Date(), -1), aciertos: 1, total: 2, porcentaje: 50, aprobado: false },
        { fecha: new Date(), aciertos: 2, total: 2, porcentaje: 100, aprobado: true },
      ],
    });
    await Progreso.create({ usuario: pedro._id, modulo: d1._id, aprobado_en: new Date() });

    const editor = await comoEditor();
    const lista = await editor.get(`/api/panel/alumnos?curso=${curso.id}`);
    expect(lista.body).toMatchObject({ total: 1, modulos_publicados: 2, curso: { id: curso.id } });
    expect(lista.body.cursos).toHaveLength(2);
    const fila = lista.body.alumnos[0];
    expect(fila).toMatchObject({ nombre: 'Lucía', avance: { aprobados: 1 }, acceso: { motivo: 'acceso_activo' } });

    // Todos los alumnos (también los que no compraron este curso).
    const todos = await editor.get(`/api/panel/alumnos?curso=${curso.id}&todos=1`);
    expect(todos.body.alumnos.map((a) => [a.nombre, a.acceso.motivo]).sort()).toEqual([
      ['Lucía', 'acceso_activo'],
      ['Martín', 'sin_compra'],
      ['Pedro', 'sin_compra'],
    ]);
    const busqueda = await editor.get(`/api/panel/alumnos?curso=${curso.id}&todos=1&buscar=mart`);
    expect(busqueda.body.alumnos.map((a) => a.nombre)).toEqual(['Martín']);

    const delOtro = await editor.get(`/api/panel/alumnos?curso=${otro.id}`);
    expect(delOtro.body.alumnos.map((a) => [a.nombre, a.acceso.motivo, a.avance.aprobados]).sort()).toEqual([
      ['Lucía', 'acceso_expirado', 0],
      ['Pedro', 'acceso_activo', 1],
    ]);

    const detalle = await editor.get(`/api/panel/alumnos/${lucia.id}`);
    expect(detalle.body.alumno).toMatchObject({ nombre: 'Lucía' });
    expect(detalle.body.cursos.map((c) => [c.curso.titulo, c.acceso.motivo])).toEqual([
      ['Curso de prueba', 'acceso_activo'],
      ['Manejo defensivo', 'acceso_expirado'],
    ]);
    const [enPrueba] = detalle.body.cursos;
    expect(enPrueba.modulos.map((m) => [m.id, m.estado])).toEqual([
      [m1.id, 'aprobado'],
      [m2.id, 'disponible'],
    ]);
    expect(enPrueba.modulos[0].intentos.map((i) => i.aprobado)).toEqual([true, false]);
  });
});

describe('administración', () => {
  it('cambia roles, extiende o quita el acceso a cada curso, y no permite que un admin se degrade a sí mismo', async () => {
    const curso = await cursoDePrueba();
    const otro = await createCurso();
    const yo = await createUser({ rol: 'admin', acceso: false });
    const admin = agentAs(app, config, yo);
    const alumno = await createUser({ acceso: false });

    const extendido = await admin
      .patch(`/api/panel/usuarios/${alumno.id}`)
      .send({ acceso: { accion: 'extender', curso: curso.id, dias: 30 } });
    expect(extendido.status).toBe(200);
    expect(extendido.body.acceso).toMatchObject({ curso: { id: curso.id }, tiene_acceso: true, dias_restantes: 30 });
    expect(await Acceso.findOne({ usuario: alumno._id, curso: curso._id }).lean()).toMatchObject({ origen: 'manual' });

    // Los días se suman al vencimiento vigente.
    const sumado = await admin
      .patch(`/api/panel/usuarios/${alumno.id}`)
      .send({ acceso: { accion: 'extender', curso: curso.id, dias: 10 } });
    expect(sumado.body.acceso.dias_restantes).toBe(40);

    // El otro curso no cambia.
    expect(await Acceso.exists({ usuario: alumno._id, curso: otro._id })).toBeNull();

    const quitado = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ acceso: { accion: 'quitar', curso: curso.id } });
    expect(quitado.body.acceso).toMatchObject({ tiene_acceso: false, motivo: 'acceso_expirado' });
    expect(
      (
        await admin
          .patch(`/api/panel/usuarios/${alumno.id}`)
          .send({ acceso: { accion: 'extender', curso: '0123456789abcdef01234567', dias: 5 } })
      ).status,
    ).toBe(404);
    expect((await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ acceso: { accion: 'extender', dias: 5 } })).status).toBe(400);

    const desactivado = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ activo: false });
    expect(desactivado.body.usuario.activo).toBe(false);

    const instructor = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ rol: 'instructor', activo: true });
    expect(instructor.body.usuario).toMatchObject({ rol: 'instructor', activo: true });

    const auto = await admin.patch(`/api/panel/usuarios/${yo.id}`).send({ rol: 'alumno' });
    expect(auto.status).toBe(400);
    expect((await User.findById(yo.id)).rol).toBe('admin');

    const filtro = await admin.get('/api/panel/usuarios?rol=instructor');
    expect(filtro.body.usuarios.map((u) => u.id)).toEqual([alumno.id]);
  });

  it('elimina a un alumno con todos sus datos: los cobros quedan sin datos personales', async () => {
    const admin = await comoAdmin();
    const curso = await cursoDePrueba();
    const modulo = await createModulo({ curso: curso._id });
    const ana = await createUser({ nombre: 'Ana Pérez', email: 'ana@example.com' });
    const sesionAna = agentAs(app, config, ana);
    await Progreso.create({ usuario: ana._id, modulo: modulo._id, aprobado_en: new Date() });
    const base = { curso: curso._id, monto: 100, moneda: 'UYU', dias_acceso: 30, estado: 'aprobado' };
    await Pago.create({ ...base, usuario: ana._id, email: ana.email, concepto: 'Compra de Ana' });
    // La anotó una escuela: vínculo, cupo usado y su nombre en la lista del pago de cupos.
    const escuela = await createUser({ rol: 'instructor', acceso: false });
    await Vinculo.create({ instructor: escuela._id, alumno: ana._id, cursos: [curso._id] });
    await Cupo.create({
      instructor: escuela._id,
      curso: curso._id,
      dias_acceso: 30,
      origen: 'compra',
      estado: 'asignado',
      alumno: ana._id,
    });
    await Pago.create({
      ...base,
      usuario: escuela._id,
      email: escuela.email,
      tipo: 'cupos',
      cantidad: 2,
      alumnos: [
        { nombre: 'Ana Pérez', email: 'ana@example.com' },
        { nombre: 'Beto', email: 'beto@example.com' },
      ],
      concepto: 'Cupos de la escuela',
    });

    expect((await admin.delete(`/api/panel/usuarios/${ana.id}`)).status).toBe(204);

    expect(await User.findById(ana._id)).toBeNull();
    expect(await Progreso.countDocuments({ usuario: ana._id })).toBe(0);
    expect(await Acceso.countDocuments({ usuario: ana._id })).toBe(0);
    expect(await Vinculo.countDocuments({})).toBe(0);
    expect(await Cupo.findOne({ estado: 'asignado' })).toMatchObject({ alumno: null });
    expect(await Pago.findOne({ concepto: 'Compra de Ana' })).toMatchObject({ usuario: null, email: null, monto: 100 });
    const cupos = await Pago.findOne({ concepto: 'Cupos de la escuela' }).lean();
    expect(cupos.alumnos).toEqual([{ nombre: 'Beto', email: 'beto@example.com' }]);
    expect(cupos.usuario).toEqual(escuela._id);

    expect((await admin.get(`/api/panel/alumnos/${ana.id}`)).status).toBe(404);
    expect((await admin.get('/api/panel/usuarios?buscar=ana')).body.total).toBe(0);
    // Su sesión deja de valer.
    expect((await sesionAna.get('/api/auth/me')).body.user).toBeNull();
  });

  it('al eliminar a un instructor se pierden sus cupos sin usar y sus alumnos conservan el acceso', async () => {
    const admin = await comoAdmin();
    const curso = await cursoDePrueba();
    const escuela = await createUser({ rol: 'instructor', acceso: false });
    const alumno = await createUser({ curso: curso._id });
    await Vinculo.create({ instructor: escuela._id, alumno: alumno._id, cursos: [curso._id] });
    await Cupo.create({ instructor: escuela._id, curso: curso._id, dias_acceso: 30, origen: 'admin' });
    await Cupo.create({
      instructor: escuela._id,
      curso: curso._id,
      dias_acceso: 30,
      origen: 'admin',
      estado: 'asignado',
      alumno: alumno._id,
    });

    expect((await admin.delete(`/api/panel/usuarios/${escuela.id}`)).status).toBe(204);

    expect(await User.findById(escuela._id)).toBeNull();
    expect(await Cupo.countDocuments({ estado: 'disponible' })).toBe(0);
    expect(await Cupo.findOne({ estado: 'asignado' })).toMatchObject({ instructor: null, alumno: alumno._id });
    expect(await Vinculo.countDocuments({})).toBe(0);
    expect(await Acceso.countDocuments({ usuario: alumno._id })).toBe(1);
  });

  it('solo un admin elimina cuentas, y no la suya', async () => {
    const yo = await createUser({ rol: 'admin', acceso: false });
    const admin = agentAs(app, config, yo);
    const alumno = await createUser();

    const propia = await admin.delete(`/api/panel/usuarios/${yo.id}`);
    expect(propia.status).toBe(400);
    expect(propia.body.error.code).toBe('autoeliminacion');
    expect(await User.findById(yo._id)).not.toBeNull();

    expect((await (await comoEditor()).delete(`/api/panel/usuarios/${alumno.id}`)).status).toBe(403);
    expect(await User.findById(alumno._id)).not.toBeNull();

    const inexistente = await admin.delete(`/api/panel/usuarios/${new User()._id}`);
    expect(inexistente.status).toBe(404);
    expect(inexistente.body.error.code).toBe('usuario_no_encontrado');
  });

  it('lista usuarios con sus cursos vigentes y los pagos con su curso', async () => {
    const admin = await comoAdmin();
    const curso = await cursoDePrueba();
    const otro = await createCurso({ titulo: 'Manejo defensivo' });
    const alumno = await createUser();
    await darAcceso(alumno, { curso: otro, dias: 10 });
    await createUser({ dias: -2 });

    const usuarios = await admin.get('/api/panel/usuarios?rol=alumno');
    expect(usuarios.body.usuarios.map((u) => u.cursos_vigentes).sort()).toEqual([0, 2]);

    await Pago.create({
      usuario: alumno._id,
      email: alumno.email,
      curso: otro._id,
      concepto: 'Manejo defensivo',
      monto: 1500,
      moneda: 'UYU',
      dias_acceso: 30,
      estado: 'aprobado',
    });
    const pagos = await admin.get('/api/panel/pagos');
    expect(pagos.body.pagos[0]).toMatchObject({
      estado: 'aprobado',
      monto: 1500,
      usuario: { email: alumno.email },
      curso: { id: otro.id, titulo: 'Manejo defensivo' },
    });
    expect(curso).toBeTruthy();
  });

  it('el resumen cuenta cursos, accesos vigentes y pagos', async () => {
    await cursoDePrueba();
    await createCurso({ publicado: false });
    await createModulo();
    await createUser();
    await createUser({ dias: -1 });
    const admin = await comoAdmin();
    const res = await admin.get('/api/panel/resumen');
    expect(res.body.resumen).toMatchObject({ cursos: 2, cursos_publicados: 1, modulos: 1, publicados: 1, alumnos: 2, accesos_vigentes: 1 });
    expect(res.body.resumen.pagos_30_dias).toEqual({ cantidad: 0, ingresos: {} });
  });

  it('las preguntas de ejemplo se pueden armar con el helper', () => {
    expect(pregunta('x', 2, 4).opciones.map((o) => o.correcta)).toEqual([false, false, true, false]);
  });
});
