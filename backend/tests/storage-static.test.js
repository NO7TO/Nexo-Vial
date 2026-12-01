import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createS3Storage, createLocalStorage } from '../src/services/storage/index.js';
import { connectTestDb, disconnectTestDb, makeApp } from './helpers.js';

describe('almacenamiento S3 (URLs prefirmadas)', () => {
  it('genera una URL firmada con vencimiento y tipo de contenido', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'AKIAEJEMPLO';
    process.env.AWS_SECRET_ACCESS_KEY = 'secreto-de-ejemplo';
    const storage = await createS3Storage({
      mediaDir: '/tmp',
      s3: { bucket: 'nexovial-videos', region: 'us-east-1', prefix: 'prod/', forcePathStyle: false },
    });
    const url = new URL(
      await storage.sourceUrl({ video: { fuentes: [{ archivo: 'clase-1.mp4', tipo: 'video/mp4' }] }, index: 0, expiresInSeconds: 3600 }),
    );
    expect(url.hostname).toBe('nexovial-videos.s3.us-east-1.amazonaws.com');
    expect(url.pathname).toBe('/prod/videos/clase-1.mp4');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(url.searchParams.get('response-content-type')).toBe('video/mp4');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(storage.needsStreamToken).toBe(false);
  });

  it('funciona con servicios compatibles (Cloudflare R2) y respeta el máximo de 7 días', async () => {
    const storage = await createS3Storage({
      mediaDir: '/tmp',
      s3: { bucket: 'videos', region: 'auto', endpoint: 'https://cuenta.r2.cloudflarestorage.com', prefix: '', forcePathStyle: true },
    });
    const url = new URL(
      await storage.sourceUrl({ video: { fuentes: [{ archivo: 'a.mp4', tipo: 'video/mp4' }] }, index: 0, expiresInSeconds: 30 * 86400 }),
    );
    expect(url.origin).toBe('https://cuenta.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/videos/videos/a.mp4');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('604800');
  });

  it('miniaturas: URL absoluta tal cual o servida por la API', () => {
    const local = createLocalStorage({ mediaDir: '/tmp' });
    expect(local.thumbnailUrl({ baseUrl: 'https://api.x', video: { miniatura: 'https://cdn.x/a.jpg' } })).toBe('https://cdn.x/a.jpg');
    expect(local.thumbnailUrl({ baseUrl: 'https://api.x', video: { miniatura: 'a b.jpg' } })).toBe(
      'https://api.x/api/media/thumbs/a%20b.jpg',
    );
    expect(local.thumbnailUrl({ baseUrl: 'https://api.x', video: { miniatura: '' } })).toBeNull();
  });
});

describe('frontend servido por la API (STATIC_DIR)', () => {
  let dir;
  beforeAll(async () => {
    await connectTestDb();
    dir = await mkdtemp(path.join(os.tmpdir(), 'nexovial-static-'));
    await mkdir(path.join(dir, 'assets'));
    await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>Nexo Vial</title>');
    await writeFile(path.join(dir, 'assets', 'app.js'), 'console.log(1)');
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
    await disconnectTestDb();
  });

  it('sirve index.html para las rutas del SPA sin romper la API', async () => {
    const { app } = makeApp({ STATIC_DIR: dir });
    expect((await request(app).get('/')).text).toContain('<title>Nexo Vial</title>');
    expect((await request(app).get('/app/modulos/123')).text).toContain('<title>Nexo Vial</title>');
    expect((await request(app).get('/assets/app.js')).headers['cache-control']).toMatch(/immutable/);
    expect((await request(app).get('/api/health')).body.status).toBe('ok');
    expect((await request(app).get('/api/no-existe')).status).toBe(404);
  });
});
