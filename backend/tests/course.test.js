import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Progreso } from '../src/models/index.js';
import { createTokenService } from '../src/services/token.service.js';
import { addDays } from '../src/utils/dates.js';
import {
  connectTestDb,
  disconnectTestDb,
  clearDb,
  makeApp,
  createModulo,
  createUser,
  agentAs,
  marcarVideoVisto,
  respuestasCorrectas,
  respuestasIncorrectas,
  pathOf,
} from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const { app, config } = makeApp();

async function cursoDeTres() {
  const m1 = await createModulo({ orden: 1, titulo: 'Uno' });
  const m2 = await createModulo({ orden: 2, titulo: 'Dos' });
  const m3 = await createModulo({ orden: 3, titulo: 'Tres' });
  await createModulo({ orden: 4, titulo: 'Borrador', publicado: false });
  return [m1, m2, m3];
}

describe('GET /api/curso (público, para la landing)', () => {
  it('muestra el temario publicado sin preguntas ni videos', async () => {
    await cursoDeTres();
    const res = await request(app).get('/api/curso');
    expect(res.status).toBe(200);
    expect(res.body.curso).toMatchObject({ precio: 0, moneda: 'UYU', dias_acceso: 90, pagos_habilitados: false });
    expect(res.body.modulos.map((m) => m.titulo)).toEqual(['Uno', 'Dos', 'Tres']);
    expect(res.body.modulos[0]).toMatchObject({ orden: 1, preguntas: 2, duracion_segundos: 20 });
    const json = JSON.stringify(res.body);
    expect(json).not.toMatch(/correcta|enunciado|clip\.mp4|fuentes/);
  });
});

describe('estado del curso', () => {
  it('requiere sesión', async () => {
    expect((await request(app).get('/api/curso/estado')).status).toBe(401);
  });

  it('un alumno que no compró ve el temario bloqueado y no puede abrir módulos', async () => {
    const [m1] = await cursoDeTres();
    const alumno = await createUser({ acceso: false });
    const agent = agentAs(app, config, alumno);
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.acceso).toMatchObject({ tiene_acceso: false, motivo: 'sin_compra' });
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['bloqueado', 'bloqueado', 'bloqueado']);

    const res = await agent.get(`/api/curso/modulos/${m1.id}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('sin_compra');
  });

  it('con el acceso vencido tampoco (aunque haya aprobado módulos)', async () => {
    const [m1] = await cursoDeTres();
    const alumno = await createUser({ fecha_expiracion: addDays(new Date(), -1) });
    await Progreso.create({ usuario: alumno._id, modulo: m1._id, aprobado_en: new Date() });
    const agent = agentAs(app, config, alumno);
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['aprobado', 'bloqueado', 'bloqueado']);
    expect((await agent.get(`/api/curso/modulos/${m1.id}`)).body.error.code).toBe('acceso_expirado');
  });
});

describe('recorrido de un alumno', () => {
  it('ve el video, responde, y al aprobar se desbloquea el módulo siguiente', async () => {
    const [m1, m2, m3] = await cursoDeTres();
    const alumno = await createUser();
    const agent = agentAs(app, config, alumno);

    let estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['disponible', 'bloqueado', 'bloqueado']);
    expect((await agent.get(`/api/curso/modulos/${m2.id}`)).body.error.code).toBe('modulo_bloqueado');

    // Detalle: preguntas sin la respuesta correcta.
    const detalle = await agent.get(`/api/curso/modulos/${m1.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body.modulo).toMatchObject({ titulo: 'Uno', video_disponible: true, minimo_aprobacion: 100 });
    expect(detalle.body.modulo.preguntas).toHaveLength(2);
    expect(JSON.stringify(detalle.body)).not.toMatch(/correcta|explicacion/);
    expect(detalle.body.siguiente).toMatchObject({ titulo: 'Dos', desbloqueado: false });

    // Sin ver el video no se puede responder.
    const temprano = await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: respuestasCorrectas(m1) });
    expect(temprano.status).toBe(409);
    expect(temprano.body.error.code).toBe('video_no_visto');

    await marcarVideoVisto(alumno, m1);

    // Mal: no aprueba y solo sabe qué preguntas falló.
    const mal = await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: respuestasIncorrectas(m1) });
    expect(mal.body).toMatchObject({ aprobado: false, aciertos: 0, total: 2, porcentaje: 0 });
    expect(mal.body.resultados[0]).toEqual({ pregunta: String(m1.preguntas[0]._id), correcta: false });
    expect((await agent.get(`/api/curso/modulos/${m2.id}`)).status).toBe(403);

    // Esperar el mínimo entre intentos.
    await Progreso.updateOne({ usuario: alumno._id, modulo: m1._id }, { $set: { 'intentos.0.fecha': addDays(new Date(), -1) } });

    // Bien: aprueba y ve las explicaciones.
    const bien = await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: respuestasCorrectas(m1) });
    expect(bien.body).toMatchObject({ aprobado: true, aciertos: 2, total: 2, porcentaje: 100 });
    expect(bien.body.resultados[0]).toMatchObject({ correcta: true, explicacion: 'Explicación: ¿Primera?' });
    expect(bien.body.siguiente).toMatchObject({ id: m2.id, titulo: 'Dos' });
    expect(bien.body.resumen).toMatchObject({ total: 3, aprobados: 1, modulo_actual: m2.id });

    estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['aprobado', 'disponible', 'bloqueado']);
    expect(estado.body.modulos[0].progreso).toMatchObject({ video_visto: true, intentos: 2 });
    expect((await agent.get(`/api/curso/modulos/${m2.id}`)).status).toBe(200);
    expect((await agent.get(`/api/curso/modulos/${m3.id}`)).status).toBe(403);
  });

  it('limita los intentos muy seguidos', async () => {
    const [m1] = await cursoDeTres();
    const alumno = await createUser();
    await marcarVideoVisto(alumno, m1);
    const agent = agentAs(app, config, alumno);
    await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: respuestasIncorrectas(m1) });
    const otra = await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: respuestasCorrectas(m1) });
    expect(otra.status).toBe(429);
  });

  it('el avance del video se informa mientras se reproduce y no se puede adelantar de golpe', async () => {
    const [m1] = await cursoDeTres();
    const alumno = await createUser();
    const agent = agentAs(app, config, alumno);
    const r1 = await agent.post(`/api/curso/modulos/${m1.id}/progreso`).send({ posicion: 19, duracion: 20 });
    expect(r1.body).toEqual({ posicion_max: 15, duracion: 20, video_visto: false });

    // Pasan 10 segundos reales: ahora sí llega al final.
    await Progreso.updateOne(
      { usuario: alumno._id, modulo: m1._id },
      { $set: { 'video.ultima_actualizacion': new Date(Date.now() - 10_000) } },
    );
    const r2 = await agent.post(`/api/curso/modulos/${m1.id}/progreso`).send({ posicion: 20, duracion: 20 });
    expect(r2.body).toEqual({ posicion_max: 20, duracion: 20, video_visto: true });
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos[0].estado).toBe('evaluacion');
  });
});

describe('numeración para los alumnos', () => {
  it('los módulos se numeran entre los publicados: un borrador intermedio no deja huecos', async () => {
    const m1 = await createModulo({ orden: 1, titulo: 'Uno' });
    await createModulo({ orden: 2, titulo: 'Borrador', publicado: false });
    const m3 = await createModulo({ orden: 3, titulo: 'Tres' });
    const alumno = await createUser();
    const agent = agentAs(app, config, alumno);

    const publico = await request(app).get('/api/curso');
    expect(publico.body.modulos.map((m) => [m.titulo, m.orden])).toEqual([
      ['Uno', 1],
      ['Tres', 2],
    ]);
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos.map((m) => m.orden)).toEqual([1, 2]);
    const detalle = await agent.get(`/api/curso/modulos/${m1.id}`);
    expect(detalle.body.modulo.orden).toBe(1);
    expect(detalle.body.siguiente).toMatchObject({ id: m3.id, orden: 2 });
  });
});

describe('módulos sin evaluación', () => {
  it('se aprueban al terminar de ver el video y desbloquean el siguiente', async () => {
    const m1 = await createModulo({ orden: 1, titulo: 'Solo video', preguntas: [] });
    const m2 = await createModulo({ orden: 2, titulo: 'Con preguntas' });
    const alumno = await createUser();
    const agent = agentAs(app, config, alumno);

    const detalle = await agent.get(`/api/curso/modulos/${m1.id}`);
    expect(detalle.body.modulo.preguntas).toEqual([]);
    expect(detalle.body.siguiente).toMatchObject({ id: m2.id, desbloqueado: false });

    await agent.post(`/api/curso/modulos/${m1.id}/progreso`).send({ posicion: 15, duracion: 20 });
    await Progreso.updateOne(
      { usuario: alumno._id, modulo: m1._id },
      { $set: { 'video.ultima_actualizacion': new Date(Date.now() - 10_000) } },
    );
    const fin = await agent.post(`/api/curso/modulos/${m1.id}/progreso`).send({ posicion: 20, duracion: 20 });
    expect(fin.body.video_visto).toBe(true);

    const progreso = await Progreso.findOne({ usuario: alumno._id, modulo: m1._id }).lean();
    expect(progreso.aprobado_en).toBeInstanceOf(Date);
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['aprobado', 'disponible']);
    expect((await agent.get(`/api/curso/modulos/${m2.id}`)).status).toBe(200);

    // No hay evaluación para responder.
    const evaluacion = await agent.post(`/api/curso/modulos/${m1.id}/evaluacion`).send({ respuestas: [] });
    expect(evaluacion.status).toBe(409);
    expect(evaluacion.body.error.code).toBe('sin_preguntas');
  });
});

describe('reproducción', () => {
  it('fuentes locales con token de streaming que no dura más que el acceso', async () => {
    const [m1] = await cursoDeTres();
    const alumno = await createUser({ dias: 0.01 });
    const agent = agentAs(app, config, alumno);
    const res = await agent.get(`/api/curso/modulos/${m1.id}/reproduccion`);
    expect(res.status).toBe(200);
    expect(res.body.tipo).toBe('local');
    expect(res.body.fuentes[0]).toMatchObject({ tipo: 'video/mp4' });
    expect(new Date(res.body.expira_en).getTime()).toBeLessThanOrEqual(alumno.fecha_expiracion.getTime());

    const url = pathOf(res.body.fuentes[0].url);
    expect(url).toMatch(new RegExp(`^/api/modulos/${m1.id}/stream\\?f=0&token=`));
    const completo = await request(app).get(url);
    expect(completo.status).toBe(200);
    expect(completo.headers['content-type']).toBe('video/mp4');
    const rango = await request(app).get(url).set('Range', 'bytes=0-99');
    expect(rango.status).toBe(206);
    expect(rango.headers['content-range']).toBe('bytes 0-99/4096');
  });

  it('el stream rechaza tokens de otro módulo, alterados o vencidos', async () => {
    const [m1, m2] = await cursoDeTres();
    const tokens = createTokenService(config);
    const otro = tokens.signStream({ userId: 'u', videoId: m2._id, expiresAt: new Date(Date.now() + 60_000) });
    expect((await request(app).get(`/api/modulos/${m1.id}/stream?token=${otro}`)).status).toBe(401);
    expect((await request(app).get(`/api/modulos/${m1.id}/stream?token=x${otro}`)).status).toBe(401);
    const vencido = tokens.signStream({ userId: 'u', videoId: m1._id, expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).get(`/api/modulos/${m1.id}/stream?token=${vencido}`)).status).toBe(401);
    expect((await request(app).get(`/api/modulos/${m1.id}/stream`)).status).toBe(401);
  });

  it('con Bunny Stream devuelve la URL firmada del reproductor', async () => {
    const { app: appBunny, config: configBunny } = makeApp({ BUNNY_LIBRARY_ID: '777', BUNNY_API_KEY: 'k', BUNNY_TOKEN_KEY: 'tk' });
    const m = await createModulo({
      video: { proveedor: 'bunny', bunny_id: '11111111-2222-3333-4444-555555555555', estado: 'listo', duracion_segundos: 600 },
    });
    const alumno = await createUser();
    const res = await agentAs(appBunny, configBunny, alumno).get(`/api/curso/modulos/${m.id}/reproduccion`);
    expect(res.body.tipo).toBe('bunny');
    expect(res.body.embed_url).toMatch(
      /^https:\/\/player\.mediadelivery\.net\/embed\/777\/11111111-2222-3333-4444-555555555555\?token=[a-f0-9]{64}&expires=\d+/,
    );
  });

  it('un módulo con el video todavía procesándose no se puede reproducir', async () => {
    const m = await createModulo({ publicado: false, video: { proveedor: 'bunny', bunny_id: 'x', estado: 'procesando' } });
    const instructor = await createUser({ rol: 'instructor', acceso: false });
    const res = await agentAs(app, config, instructor).get(`/api/curso/modulos/${m.id}/reproduccion`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('video_no_disponible');
  });
});

describe('instructores y admins', () => {
  it('ven todo desbloqueado, pueden abrir borradores (vista previa) y responder sin ver el video', async () => {
    const [, , m3] = await cursoDeTres();
    const instructor = await createUser({ rol: 'instructor', acceso: false });
    const agent = agentAs(app, config, instructor);
    const estado = await agent.get('/api/curso/estado');
    expect(estado.body.acceso.motivo).toBe('staff');
    expect(estado.body.modulos.map((m) => m.estado)).toEqual(['disponible', 'disponible', 'disponible']);

    const borrador = await createModulo({ publicado: false, titulo: 'Borrador nuevo' });
    const previa = await agent.get(`/api/curso/modulos/${borrador.id}`);
    expect(previa.body.modulo).toMatchObject({ titulo: 'Borrador nuevo', vista_previa: true, publicado: false });

    const r = await agent.post(`/api/curso/modulos/${m3.id}/evaluacion`).send({ respuestas: respuestasCorrectas(m3) });
    expect(r.body.aprobado).toBe(true);
  });

  it('un alumno no ve los borradores', async () => {
    const borrador = await createModulo({ publicado: false });
    const alumno = await createUser();
    expect((await agentAs(app, config, alumno).get(`/api/curso/modulos/${borrador.id}`)).status).toBe(404);
  });
});
