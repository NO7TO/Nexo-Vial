import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Permission, User } from '../src/models/index.js';
import { createTokenService } from '../src/services/token.service.js';
import { connectTestDb, disconnectTestDb, clearDb, makeApp, registerAndLogin, createVideo, expireUser, pathOf } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

describe('GET /api/videos', () => {
  const { app } = makeApp();

  it('requiere sesión', async () => {
    const res = await request(app).get('/api/videos');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('no_autenticado');
  });

  it('lista solo los publicados, en orden, sin rutas de archivo ni URLs de reproducción', async () => {
    await createVideo({ slug: 'segundo', orden: 2 });
    await createVideo({ slug: 'primero', orden: 1 });
    await createVideo({ slug: 'oculto', orden: 0, publicado: false });
    const { agent } = await registerAndLogin(app);

    const res = await agent.get('/api/videos');
    expect(res.status).toBe(200);
    expect(res.body.videos.map((v) => v.slug)).toEqual(['primero', 'segundo']);
    expect(res.body.videos[0]).not.toHaveProperty('fuentes');
    expect(res.body.videos[0].miniatura_url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/media\/thumbs\/clip\.jpg$/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('detalle de un video y 404 para ids inexistentes o inválidos', async () => {
    const v = await createVideo({ slug: 'uno' });
    const { agent } = await registerAndLogin(app);
    expect((await agent.get(`/api/videos/${v.id}`)).body.video.slug).toBe('uno');
    expect((await agent.get('/api/videos/000000000000000000000000')).status).toBe(404);
    expect((await agent.get('/api/videos/no-es-un-id')).status).toBe(404);
  });
});

describe('checkAccess: GET /api/access', () => {
  const { app } = makeApp();

  it('usuario recién registrado: acceso vigente por 90 días', async () => {
    const { agent } = await registerAndLogin(app);
    const res = await agent.get('/api/access');
    expect(res.body).toMatchObject({ tiene_acceso: true, motivo: 'acceso_activo', dias_restantes: 90, activo: true });
  });

  it('usuario vencido', async () => {
    const { agent, user } = await registerAndLogin(app);
    await expireUser(user._id);
    expect((await agent.get('/api/access')).body).toMatchObject({ tiene_acceso: false, motivo: 'acceso_expirado', dias_restantes: 0 });
  });

  it('usuario desactivado sin estar vencido', async () => {
    const { agent, user } = await registerAndLogin(app);
    await User.updateOne({ _id: user._id }, { $set: { activo: false } });
    expect((await agent.get('/api/access')).body).toMatchObject({ tiene_acceso: false, motivo: 'usuario_inactivo' });
  });
});

describe('acceso por video: GET /api/access/videos/:id', () => {
  const { app } = makeApp();

  it('con acceso vigente devuelve fuentes reproducibles', async () => {
    const v = await createVideo();
    const { agent } = await registerAndLogin(app);
    const res = await agent.get(`/api/access/videos/${v.id}`);
    expect(res.body).toMatchObject({ video_id: v.id, tiene_acceso: true });
    expect(res.body.fuentes).toHaveLength(1);
    expect(res.body.fuentes[0]).toMatchObject({ tipo: 'video/mp4' });
    expect(res.body.fuentes[0].url).toMatch(new RegExp(`/api/videos/${v.id}/stream\\?f=0&token=`));
    const vence = new Date(res.body.fuentes_expiran_en).getTime() - Date.now();
    expect(vence).toBeGreaterThan(115 * 60_000);
    expect(vence).toBeLessThanOrEqual(120 * 60_000);
  });

  it('usuario vencido: sin acceso y sin fuentes', async () => {
    const v = await createVideo();
    const { agent, user } = await registerAndLogin(app);
    await expireUser(user._id);
    const res = await agent.get(`/api/access/videos/${v.id}`);
    expect(res.body).toMatchObject({ tiene_acceso: false, motivo: 'acceso_expirado', fuentes: [] });
  });

  it('el token de streaming no dura más que el acceso del usuario', async () => {
    const v = await createVideo();
    const { agent, user } = await registerAndLogin(app);
    const vence = new Date(Date.now() + 30 * 60_000);
    await User.updateOne({ _id: user._id }, { $set: { fecha_expiracion: vence } });
    const res = await agent.get(`/api/access/videos/${v.id}`);
    expect(Math.abs(new Date(res.body.fuentes_expiran_en) - vence)).toBeLessThan(1000);
  });

  it('video restringido: requiere permiso explícito, que también puede vencer', async () => {
    const v = await createVideo({ acceso: 'restringido' });
    const { agent, user } = await registerAndLogin(app);

    expect((await agent.get(`/api/access/videos/${v.id}`)).body).toMatchObject({
      tiene_acceso: false,
      motivo: 'permiso_requerido',
      fuentes: [],
    });

    await Permission.create({ usuario: user._id, video: v._id });
    expect((await agent.get(`/api/access/videos/${v.id}`)).body.tiene_acceso).toBe(true);

    await Permission.updateOne({ usuario: user._id }, { $set: { expira_en: new Date(Date.now() - 1000) } });
    expect((await agent.get(`/api/access/videos/${v.id}`)).body.motivo).toBe('permiso_vencido');
  });

  it('videos no publicados no existen para el usuario', async () => {
    const v = await createVideo({ publicado: false });
    const { agent } = await registerAndLogin(app);
    expect((await agent.get(`/api/access/videos/${v.id}`)).status).toBe(404);
  });
});

describe('streaming protegido', () => {
  const { app, config } = makeApp();

  async function streamUrl(videoData) {
    const v = await createVideo(videoData);
    const { agent, user } = await registerAndLogin(app);
    const res = await agent.get(`/api/access/videos/${v.id}`);
    return { v, user, url: pathOf(res.body.fuentes[0].url) };
  }

  it('sirve el archivo completo y por rangos (206) sin necesidad de cookie', async () => {
    const { url } = await streamUrl();
    const full = await request(app).get(url).buffer(true);
    expect(full.status).toBe(200);
    expect(full.headers['content-type']).toBe('video/mp4');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Number(full.headers['content-length'])).toBe(4096);

    const partial = await request(app).get(url).set('Range', 'bytes=0-99').buffer(true);
    expect(partial.status).toBe(206);
    expect(partial.headers['content-range']).toBe('bytes 0-99/4096');
    expect(Number(partial.headers['content-length'])).toBe(100);
  });

  it('rechaza pedidos sin token, con token alterado o de otro video', async () => {
    const { v, url } = await streamUrl();
    const otro = await createVideo();
    expect((await request(app).get(`/api/videos/${v.id}/stream`)).status).toBe(401);
    expect((await request(app).get(`${url}x`)).status).toBe(401);
    expect((await request(app).get(url.replace(v.id, otro.id))).status).toBe(401);
  });

  it('rechaza tokens vencidos', async () => {
    const v = await createVideo();
    const token = createTokenService(config).signStream({ userId: 'u', videoId: v.id, expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).get(`/api/videos/${v.id}/stream?token=${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('token_stream_invalido');
  });

  it('no permite salir de la carpeta de videos (path traversal)', async () => {
    const { url } = await streamUrl({ fuentes: [{ archivo: '../../../package.json', tipo: 'video/mp4' }] });
    expect((await request(app).get(url)).status).toBe(400);
  });

  it('archivo inexistente: 404', async () => {
    const { url } = await streamUrl({ fuentes: [{ archivo: 'no-existe.mp4', tipo: 'video/mp4' }] });
    expect((await request(app).get(url)).status).toBe(404);
  });

  it('miniaturas públicas con caché', async () => {
    const res = await request(app).get('/api/media/thumbs/clip.jpg');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/max-age=604800/);
    expect((await request(app).get('/api/media/thumbs/nada.jpg')).status).toBe(404);
  });
});
