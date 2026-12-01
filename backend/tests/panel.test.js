import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Modulo, Progreso, User, Pago } from '../src/models/index.js';
import { createBunnyService } from '../src/services/bunny.service.js';
import { addDays } from '../src/utils/dates.js';
import { connectTestDb, disconnectTestDb, clearDb, makeApp, testConfig, createModulo, createUser, agentAs, pregunta } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const { app, config } = makeApp();

const preguntasForm = [
  {
    enunciado: '¿Qué se ajusta antes de arrancar?',
    opciones: [{ texto: 'Espejos, asiento y cinto', correcta: true }, { texto: 'La radio' }],
    explicacion: 'Preconducción.',
  },
  { enunciado: '¿A cuántas RPM se cambia?', opciones: [{ texto: '1000' }, { texto: '2000 a 2500', correcta: true }, { texto: '4000' }] },
];

describe('permisos del panel', () => {
  it('sin sesión 401, alumno 403, instructor y admin 200', async () => {
    expect((await request(app).get('/api/panel/modulos')).status).toBe(401);
    const alumno = await createUser();
    expect((await agentAs(app, config, alumno).get('/api/panel/modulos')).status).toBe(403);
    for (const rol of ['instructor', 'admin']) {
      const u = await createUser({ rol, acceso: false });
      expect((await agentAs(app, config, u).get('/api/panel/modulos')).status).toBe(200);
    }
  });

  it('usuarios, pagos y ajustes son solo para admins', async () => {
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    for (const path of ['/api/panel/usuarios', '/api/panel/pagos', '/api/panel/ajustes']) {
      expect((await instructor.get(path)).status).toBe(403);
    }
    const resumen = await instructor.get('/api/panel/resumen');
    expect(resumen.body.resumen).not.toHaveProperty('pagos_30_dias');
  });
});

describe('módulos y preguntas', () => {
  it('crea, edita preguntas (conservando ids) y publica solo cuando está completo', async () => {
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    await createModulo({ orden: 1 });

    const creado = await instructor.post('/api/panel/modulos').send({ titulo: 'Estacionamiento', seccion: 'Maniobras' });
    expect(creado.status).toBe(201);
    expect(creado.body.modulo).toMatchObject({ orden: 2, publicado: false, faltantes: ['un video listo para reproducir'] });
    const id = creado.body.modulo.id;

    const conPreguntas = await instructor.patch(`/api/panel/modulos/${id}`).send({ preguntas: preguntasForm, minimo_aprobacion: 80 });
    expect(conPreguntas.status).toBe(200);
    const p0 = conPreguntas.body.modulo.preguntas[0];
    expect(p0.opciones.map((o) => o.correcta)).toEqual([true, false]);
    expect(conPreguntas.body.modulo.minimo_aprobacion).toBe(80);

    // Editar el texto conserva los ids (los intentos de los alumnos los referencian).
    const editado = await instructor.patch(`/api/panel/modulos/${id}`).send({
      preguntas: [{ ...preguntasForm[0], id: p0.id, enunciado: 'Antes de arrancar, ¿qué se ajusta?', opciones: p0.opciones }],
    });
    expect(editado.body.modulo.preguntas).toHaveLength(1);
    expect(editado.body.modulo.preguntas[0]).toMatchObject({ id: p0.id, enunciado: 'Antes de arrancar, ¿qué se ajusta?' });
    expect(editado.body.modulo.preguntas[0].opciones[0].id).toBe(p0.opciones[0].id);

    const sinVideo = await instructor.patch(`/api/panel/modulos/${id}`).send({ publicado: true });
    expect(sinVideo.status).toBe(409);
    expect(sinVideo.body.error.code).toBe('modulo_incompleto');

    await Modulo.updateOne({ _id: id }, { $set: { video: { proveedor: 'local', estado: 'listo', fuentes: [{ archivo: 'clip.mp4' }] } } });
    const publicado = await instructor.patch(`/api/panel/modulos/${id}`).send({ publicado: true });
    expect(publicado.body.modulo).toMatchObject({ publicado: true, faltantes: [] });
  });

  it('valida que cada pregunta tenga exactamente una opción correcta', async () => {
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    const m = await createModulo();
    const dos = await instructor.patch(`/api/panel/modulos/${m.id}`).send({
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
    const una = await instructor
      .patch(`/api/panel/modulos/${m.id}`)
      .send({ preguntas: [{ enunciado: '¿Cuál?', opciones: [{ texto: 'A', correcta: true }] }] });
    expect(una.status).toBe(400);
  });

  it('reordena los módulos', async () => {
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    const [a, b, c] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 }), await createModulo({ orden: 3 })];
    const res = await instructor.post('/api/panel/modulos/orden').send({ ids: [c.id, a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.modulos.map((m) => [m.id, m.orden])).toEqual([
      [c.id, 1],
      [a.id, 2],
      [b.id, 3],
    ]);
    expect((await instructor.post('/api/panel/modulos/orden').send({ ids: [c.id, a.id] })).status).toBe(400);
  });

  it('solo un admin elimina módulos; se borra el avance y se renumera', async () => {
    const [a, b] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 })];
    const alumno = await createUser();
    await Progreso.create({ usuario: alumno._id, modulo: a._id, aprobado_en: new Date() });
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    expect((await instructor.delete(`/api/panel/modulos/${a.id}`)).status).toBe(403);
    const admin = agentAs(app, config, await createUser({ rol: 'admin', acceso: false }));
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
    const instructor = agentAs(appB, cfg, await createUser({ rol: 'instructor', acceso: false }));
    const m = await createModulo({ orden: 3, titulo: 'Marcha atrás', video: { proveedor: 'ninguno' }, publicado: false });

    const subida = await instructor.post(`/api/panel/modulos/${m.id}/video/subida`);
    expect(subida.status).toBe(201);
    expect(subida.body.subida.endpoint).toBe('https://video.bunnycdn.com/tusupload');
    expect(subida.body.subida.headers).toMatchObject({ VideoId: subida.body.bunny_id, LibraryId: '777' });
    expect(JSON.stringify(subida.body)).not.toContain('clave-api');
    expect(fake.calls[0].headers.AccessKey).toBe('clave-api');
    expect(JSON.parse(fake.calls[0].body).title).toBe('03 · Marcha atrás');
    expect((await Modulo.findById(m.id)).video).toMatchObject({ proveedor: 'bunny', estado: 'subiendo' });

    // Bunny terminó de codificar.
    Object.assign(fake.videos.get(subida.body.bunny_id), { status: 4, length: 612.4, thumbnailFileName: 'thumbnail.jpg' });
    const sync = await instructor.post(`/api/panel/modulos/${m.id}/video/sincronizar`);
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

  it('asigna toda la biblioteca de una vez (propuesta revisable) y publica los listos', async () => {
    const fake = fakeBunnyFetch();
    const g = (n) => `aaaaaaaa-bbbb-cccc-dddd-${String(n).padStart(12, '0')}`;
    fake.videos.set(g(1), { guid: g(1), title: '01 Introducción.mp4', status: 4, length: 120, thumbnailFileName: 'thumbnail.jpg' });
    fake.videos.set(g(2), { guid: g(2), title: '02 Vía pública.mp4', status: 4, length: 95 });
    fake.videos.set(g(3), { guid: g(3), title: '12 Estacionamiento.mp4', status: 2, length: 0 });
    const cfg = testConfig(env);
    const { app: appB } = makeApp(env, { bunny: createBunnyService(cfg, { fetchImpl: fake.fetchImpl }) });
    const instructor = agentAs(appB, cfg, await createUser({ rol: 'instructor', acceso: false }));
    const intro = await createModulo({ orden: 1, titulo: 'Introducción', video: { proveedor: 'ninguno' }, publicado: false });
    const via = await createModulo({ orden: 2, titulo: 'Vía pública', video: { proveedor: 'ninguno' }, publicado: false, preguntas: [] });

    const propuesta = await instructor.get('/api/panel/bunny/asignacion');
    expect(propuesta.status).toBe(200);
    expect(propuesta.body.videos.map((v) => v.titulo)).toEqual(['01 Introducción.mp4', '02 Vía pública.mp4', '12 Estacionamiento.mp4']);
    expect(propuesta.body.propuesta).toEqual([
      { bunny_id: g(1), accion: 'asignar', modulo_id: intro.id, motivo: 'titulo' },
      { bunny_id: g(2), accion: 'asignar', modulo_id: via.id, motivo: 'titulo' },
      { bunny_id: g(3), accion: 'crear', titulo: 'Estacionamiento', motivo: 'nuevo' },
    ]);

    // Un video repetido se rechaza sin escribir nada.
    const repetida = await instructor
      .post('/api/panel/bunny/asignacion')
      .send({ asignaciones: [propuesta.body.propuesta[0], { ...propuesta.body.propuesta[0], modulo_id: via.id }] });
    expect(repetida.status).toBe(400);
    expect((await Modulo.findById(intro.id)).video.proveedor).toBe('ninguno');

    const aplicada = await instructor.post('/api/panel/bunny/asignacion').send({ asignaciones: propuesta.body.propuesta });
    expect(aplicada.body).toEqual({ asignados: 3, creados: 1, omitidos: 0 });
    expect((await Modulo.findById(intro.id)).video).toMatchObject({
      proveedor: 'bunny',
      bunny_id: g(1),
      estado: 'listo',
      duracion_segundos: 120,
    });
    const nuevo = await Modulo.findOne({ titulo: 'Estacionamiento' }).lean();
    expect(nuevo).toMatchObject({ orden: 3, publicado: false, video: { bunny_id: g(3), estado: 'procesando' } });

    // Volver a pedir la propuesta conserva lo asignado.
    const otra = await instructor.get('/api/panel/bunny/asignacion');
    expect(otra.body.propuesta.every((p) => p.motivo === 'actual')).toBe(true);

    // Publicar los listos: el que sigue procesándose queda en borrador.
    const publicar = await instructor.post('/api/panel/modulos/publicar-listos');
    expect(publicar.body).toEqual({ publicados: 2 });
    expect((await Modulo.findById(nuevo._id)).publicado).toBe(false);
  });

  it('sin claves de Bunny, la subida avisa que falta configurarlo', async () => {
    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    const m = await createModulo();
    const res = await instructor.post(`/api/panel/modulos/${m.id}/video/subida`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('bunny_no_configurado');
  });
});

describe('alumnos y su avance', () => {
  it('lista los alumnos con módulos aprobados y el detalle de intentos', async () => {
    const [m1, m2] = [await createModulo({ orden: 1 }), await createModulo({ orden: 2 })];
    const lucia = await createUser({ nombre: 'Lucía' });
    await createUser({ nombre: 'Martín', acceso: false });
    await createUser({ rol: 'instructor', nombre: 'Instructora', acceso: false });
    await Progreso.create({
      usuario: lucia._id,
      modulo: m1._id,
      aprobado_en: new Date(),
      intentos: [
        { fecha: addDays(new Date(), -1), aciertos: 1, total: 2, porcentaje: 50, aprobado: false },
        { fecha: new Date(), aciertos: 2, total: 2, porcentaje: 100, aprobado: true },
      ],
    });

    const instructor = agentAs(app, config, await createUser({ rol: 'instructor', acceso: false }));
    const lista = await instructor.get('/api/panel/alumnos');
    expect(lista.body).toMatchObject({ total: 2, modulos_publicados: 2 });
    const fila = lista.body.alumnos.find((a) => a.nombre === 'Lucía');
    expect(fila.avance.aprobados).toBe(1);
    expect(fila.acceso.motivo).toBe('acceso_activo');

    const busqueda = await instructor.get('/api/panel/alumnos?buscar=mart');
    expect(busqueda.body.alumnos.map((a) => a.nombre)).toEqual(['Martín']);

    const detalle = await instructor.get(`/api/panel/alumnos/${lucia.id}`);
    expect(detalle.body.modulos.map((m) => [m.id, m.estado])).toEqual([
      [m1.id, 'aprobado'],
      [m2.id, 'disponible'],
    ]);
    expect(detalle.body.modulos[0].intentos.map((i) => i.aprobado)).toEqual([true, false]);
  });
});

describe('administración', () => {
  it('cambia roles, extiende o quita el acceso, y no permite que un admin se degrade a sí mismo', async () => {
    const yo = await createUser({ rol: 'admin', acceso: false });
    const admin = agentAs(app, config, yo);
    const alumno = await createUser({ acceso: false });

    const extendido = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ acceso: { accion: 'extender', dias: 30 } });
    expect(extendido.body.usuario.acceso).toMatchObject({ tiene_acceso: true, dias_restantes: 30 });

    const quitado = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ acceso: { accion: 'quitar' } });
    expect(quitado.body.usuario.acceso.tiene_acceso).toBe(false);

    const instructor = await admin.patch(`/api/panel/usuarios/${alumno.id}`).send({ rol: 'instructor' });
    expect(instructor.body.usuario.rol).toBe('instructor');

    const auto = await admin.patch(`/api/panel/usuarios/${yo.id}`).send({ rol: 'alumno' });
    expect(auto.status).toBe(400);
    expect((await User.findById(yo.id)).rol).toBe('admin');

    const filtro = await admin.get('/api/panel/usuarios?rol=instructor');
    expect(filtro.body.usuarios.map((u) => u.id)).toEqual([alumno.id]);
  });

  it('ajustes del curso y listado de pagos', async () => {
    const admin = agentAs(app, config, await createUser({ rol: 'admin', acceso: false }));
    expect((await admin.get('/api/panel/ajustes')).body.ajustes).toMatchObject({ precio: 0, moneda: 'UYU', dias_acceso: 90 });
    const guardado = await admin.put('/api/panel/ajustes').send({ precio: 2490, dias_acceso: 120 });
    expect(guardado.body.ajustes).toMatchObject({ precio: 2490, moneda: 'UYU', dias_acceso: 120 });
    expect((await request(app).get('/api/curso')).body.curso).toMatchObject({ precio: 2490, dias_acceso: 120 });
    expect((await admin.put('/api/panel/ajustes').send({ moneda: 'EUR' })).status).toBe(400);

    const alumno = await createUser();
    await Pago.create({
      usuario: alumno._id,
      email: alumno.email,
      concepto: 'Curso',
      monto: 2490,
      moneda: 'UYU',
      dias_acceso: 120,
      estado: 'aprobado',
    });
    const pagos = await admin.get('/api/panel/pagos');
    expect(pagos.body.pagos[0]).toMatchObject({ estado: 'aprobado', monto: 2490, usuario: { email: alumno.email } });
  });

  it('las preguntas de ejemplo se pueden armar con el helper', () => {
    expect(pregunta('x', 2, 4).opciones.map((o) => o.correcta)).toEqual([false, false, true, false]);
  });
});
