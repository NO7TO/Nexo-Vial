import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { User, Permission, Video } from '../src/models/index.js';
import { deactivateExpiredUsers } from '../src/jobs/expireUsers.js';
import { startExpirationScheduler } from '../src/jobs/scheduler.js';
import { addDays } from '../src/utils/dates.js';
import { silentLogger } from '../src/utils/logger.js';
import { connectTestDb, disconnectTestDb, clearDb, testConfig } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const crear = (email, data) => User.create({ nombre: email, email, proveedores: ['local'], ...data });

describe('tarea nocturna: desactivar usuarios expirados', () => {
  it('desactiva solo a los vencidos y es idempotente', async () => {
    const now = new Date();
    await crear('vencido@x.com', { fecha_expiracion: addDays(now, -1) });
    await crear('vigente@x.com', { fecha_expiracion: addDays(now, 10) });
    await crear('admin@x.com', { fecha_expiracion: addDays(now, -100), rol: 'admin' });

    expect(await deactivateExpiredUsers({ now })).toMatchObject({ desactivados: 1, eliminados: 0 });

    const vencido = await User.findOne({ email: 'vencido@x.com' });
    expect(vencido.activo).toBe(false);
    expect(vencido.fecha_desactivacion).toEqual(now);
    expect((await User.findOne({ email: 'vigente@x.com' })).activo).toBe(true);
    expect((await User.findOne({ email: 'admin@x.com' })).activo).toBe(true);

    expect((await deactivateExpiredUsers({ now })).desactivados).toBe(0);
  });

  it('opcionalmente elimina cuentas vencidas hace más de N días (y sus permisos)', async () => {
    const now = new Date();
    const viejo = await crear('viejo@x.com', { fecha_expiracion: addDays(now, -400), activo: false });
    await crear('reciente@x.com', { fecha_expiracion: addDays(now, -5), activo: false });
    const video = await Video.create({ slug: 'v', titulo: 'v', fuentes: [{ archivo: 'a.mp4' }] });
    await Permission.create({ usuario: viejo._id, video: video._id });

    expect(await deactivateExpiredUsers({ now, purgeAfterDays: 365 })).toMatchObject({ eliminados: 1 });
    expect(await User.exists({ email: 'viejo@x.com' })).toBeNull();
    expect(await User.exists({ email: 'reciente@x.com' })).not.toBeNull();
    expect(await Permission.countDocuments()).toBe(0);
  });
});

describe('programación con node-cron', () => {
  it('ejecuta la tarea según la expresión cron configurada', async () => {
    const job = vi.fn().mockResolvedValue({ desactivados: 0 });
    const config = testConfig({ ENABLE_CRON: 'true', CRON_EXPIRE_SCHEDULE: '* * * * * *', CRON_TZ: 'America/Montevideo' });
    const task = startExpirationScheduler({ config, logger: silentLogger, job });
    try {
      expect(task.getNextRun()).toBeInstanceOf(Date);
      await vi.waitFor(() => expect(job).toHaveBeenCalled(), { timeout: 3000, interval: 100 });
    } finally {
      task.destroy();
    }
  });

  it('por defecto corre a las 03:00 de Montevideo (06:00 UTC)', () => {
    const task = startExpirationScheduler({ config: testConfig({ ENABLE_CRON: 'true' }), logger: silentLogger, job: vi.fn() });
    try {
      const next = task.getNextRun();
      expect(next.getUTCHours()).toBe(6);
      expect(next.getUTCMinutes()).toBe(0);
    } finally {
      task.destroy();
    }
  });

  it('se puede deshabilitar (para instancias adicionales)', () => {
    expect(startExpirationScheduler({ config: testConfig({ ENABLE_CRON: 'false' }), logger: silentLogger })).toBeNull();
  });

  it('rechaza expresiones inválidas', () => {
    expect(() =>
      startExpirationScheduler({ config: testConfig({ ENABLE_CRON: 'true', CRON_EXPIRE_SCHEDULE: 'cada noche' }), logger: silentLogger }),
    ).toThrow(/no es una expresión cron válida/);
  });
});

describe('arranque en plataformas que se duermen (Render Free)', () => {
  it('runOnStart ejecuta la tarea apenas inicia la API', async () => {
    const job = vi.fn().mockResolvedValue({ desactivados: 2 });
    const task = startExpirationScheduler({ config: testConfig({ ENABLE_CRON: 'true' }), logger: silentLogger, job, runOnStart: true });
    try {
      await vi.waitFor(() => expect(job).toHaveBeenCalledTimes(1), { timeout: 1000, interval: 20 });
    } finally {
      task.destroy();
    }
  });

  it('SEED_ON_START carga el catálogo solo si la base no tiene videos', async () => {
    const { seedCatalogIfEmpty } = await import('../src/services/catalog.service.js');
    const primera = await seedCatalogIfEmpty(silentLogger);
    expect(primera.cargados).toBeGreaterThan(0);
    const total = await Video.countDocuments();
    expect(total).toBe(primera.cargados);
    expect(await seedCatalogIfEmpty(silentLogger)).toBeNull();
    expect(await Video.countDocuments()).toBe(total);
  });
});
