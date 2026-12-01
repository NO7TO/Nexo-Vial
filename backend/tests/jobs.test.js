import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { User, Modulo, Progreso, Pago } from '../src/models/index.js';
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
    await crear('instructor@x.com', { fecha_expiracion: addDays(now, -100), rol: 'instructor' });
    await crear('sincompra@x.com', { fecha_expiracion: null });

    expect(await deactivateExpiredUsers({ now })).toMatchObject({ desactivados: 1, eliminados: 0 });
    expect((await User.findOne({ email: 'sincompra@x.com' })).activo).toBe(true);
    expect((await User.findOne({ email: 'instructor@x.com' })).activo).toBe(true);

    const vencido = await User.findOne({ email: 'vencido@x.com' });
    expect(vencido.activo).toBe(false);
    expect(vencido.fecha_desactivacion).toEqual(now);
    expect((await User.findOne({ email: 'vigente@x.com' })).activo).toBe(true);
    expect((await User.findOne({ email: 'admin@x.com' })).activo).toBe(true);

    expect((await deactivateExpiredUsers({ now })).desactivados).toBe(0);
  });

  it('opcionalmente elimina cuentas vencidas hace más de N días (su avance; los pagos quedan anónimos)', async () => {
    const now = new Date();
    const viejo = await crear('viejo@x.com', { fecha_expiracion: addDays(now, -400), activo: false });
    await crear('reciente@x.com', { fecha_expiracion: addDays(now, -5), activo: false });
    const modulo = await Modulo.create({ titulo: 'Módulo', orden: 1 });
    await Progreso.create({ usuario: viejo._id, modulo: modulo._id });
    await Pago.create({
      usuario: viejo._id,
      email: 'viejo@x.com',
      concepto: 'Curso',
      monto: 100,
      moneda: 'UYU',
      dias_acceso: 90,
      estado: 'aprobado',
    });

    expect(await deactivateExpiredUsers({ now, purgeAfterDays: 365 })).toMatchObject({ eliminados: 1 });
    expect(await User.exists({ email: 'viejo@x.com' })).toBeNull();
    expect(await User.exists({ email: 'reciente@x.com' })).not.toBeNull();
    expect(await Progreso.countDocuments()).toBe(0);
    expect(await Pago.findOne().lean()).toMatchObject({ usuario: null, email: null, estado: 'aprobado', monto: 100 });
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

  it('SEED_ON_START carga el contenido del curso (en borrador) solo si la base no tiene módulos', async () => {
    const { seedCourseIfEmpty } = await import('../src/services/catalog.service.js');
    const primera = await seedCourseIfEmpty(silentLogger);
    expect(primera.creados).toBeGreaterThan(0);
    const total = await Modulo.countDocuments();
    expect(total).toBe(primera.creados);
    const primero = await Modulo.findOne({ orden: 1 }).lean();
    expect(primero.publicado).toBe(false);
    expect(primero.preguntas.every((p) => p.opciones.filter((o) => o.correcta).length === 1)).toBe(true);
    expect(await seedCourseIfEmpty(silentLogger)).toBeNull();
    expect(await Modulo.countDocuments()).toBe(total);
  });

  it('los módulos de ejemplo (npm run seed) tienen video local y preguntas válidas', async () => {
    const { syncCatalog } = await import('../src/services/catalog.service.js');
    const { cargados } = await syncCatalog();
    expect(cargados).toBeGreaterThan(0);
    const ejemplo = await Modulo.findOne({ orden: 1 }).lean();
    expect(ejemplo).toMatchObject({ publicado: true, video: { proveedor: 'local', estado: 'listo' } });
    expect(ejemplo.preguntas.every((p) => p.opciones.filter((o) => o.correcta).length === 1)).toBe(true);
  });

  it('migración: el rol "usuario" de la versión anterior pasa a "alumno"', async () => {
    const { runMigrations } = await import('../src/services/migrations.js');
    await User.collection.insertOne({ nombre: 'Viejo', email: 'viejo@x.com', rol: 'usuario', activo: true, proveedores: [] });
    await runMigrations(silentLogger);
    expect((await User.findOne({ email: 'viejo@x.com' })).rol).toBe('alumno');
  });
});
