import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Acceso, Ajustes, AJUSTES_ID, Curso, User, Modulo, Progreso, Pago } from '../src/models/index.js';
import { processExpiredAccess } from '../src/jobs/expireUsers.js';
import { startExpirationScheduler } from '../src/jobs/scheduler.js';
import { addDays } from '../src/utils/dates.js';
import { silentLogger } from '../src/utils/logger.js';
import { connectTestDb, disconnectTestDb, clearDb, testConfig, cursoDePrueba, createCurso } from './helpers.js';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearDb);

const crear = (email, data) => User.create({ nombre: email, email, proveedores: ['local'], ...data });
const acceso = async (usuario, dias, curso = null) =>
  Acceso.create({ usuario: usuario._id, curso: (curso ?? (await cursoDePrueba()))._id, fecha_expiracion: addDays(new Date(), dias) });

describe('tarea nocturna: accesos vencidos', () => {
  it('informa los accesos que vencieron en las últimas 24 horas sin desactivar cuentas', async () => {
    const now = new Date();
    const vencido = await crear('vencido@x.com');
    await acceso(vencido, -0.5);
    await acceso(await crear('viejo@x.com'), -3);
    await acceso(await crear('vigente@x.com'), 10);
    await crear('sincompra@x.com');

    expect(await processExpiredAccess({ now })).toMatchObject({ vencidos: 1, eliminados: 0 });
    // El acceso vence solo; la cuenta sigue activa (puede renovar o cursar otros cursos).
    expect(await User.countDocuments({ activo: false })).toBe(0);
    expect((await processExpiredAccess({ now })).vencidos).toBe(1);
  });

  it('opcionalmente elimina cuentas con todos los accesos vencidos hace más de N días (su avance; los pagos quedan anónimos)', async () => {
    const now = new Date();
    const otro = await createCurso();
    const viejo = await crear('viejo@x.com', { ultimo_login: addDays(now, -500) });
    await acceso(viejo, -400);
    await acceso(viejo, -380, otro);
    const conOtroVigente = await crear('otro-vigente@x.com');
    await acceso(conOtroVigente, -400);
    await acceso(conOtroVigente, 20, otro);
    const reciente = await crear('reciente@x.com');
    await acceso(reciente, -5);
    // Venció hace mucho, pero sigue ingresando (por ejemplo, a cursos gratis): no se elimina.
    const activo = await crear('activo@x.com', { ultimo_login: addDays(now, -2) });
    await acceso(activo, -400);
    const instructor = await crear('instructor@x.com', { rol: 'instructor' });
    await acceso(instructor, -400);

    const modulo = await Modulo.create({ titulo: 'Módulo', orden: 1, curso: otro._id });
    await Progreso.create({ usuario: viejo._id, modulo: modulo._id });
    await Pago.create({
      usuario: viejo._id,
      email: 'viejo@x.com',
      curso: otro._id,
      concepto: 'Curso',
      monto: 100,
      moneda: 'UYU',
      dias_acceso: 90,
      estado: 'aprobado',
    });

    expect(await processExpiredAccess({ now, purgeAfterDays: 365 })).toMatchObject({ eliminados: 1 });
    expect(await User.exists({ email: 'viejo@x.com' })).toBeNull();
    for (const email of ['otro-vigente@x.com', 'reciente@x.com', 'activo@x.com', 'instructor@x.com']) {
      expect(await User.exists({ email })).not.toBeNull();
    }
    expect(await Progreso.countDocuments()).toBe(0);
    expect(await Acceso.countDocuments({ usuario: viejo._id })).toBe(0);
    expect(await Pago.findOne().lean()).toMatchObject({ usuario: null, email: null, estado: 'aprobado', monto: 100 });
    expect((await processExpiredAccess({ now, purgeAfterDays: 365 })).eliminados).toBe(0);
  });
});

describe('programación con node-cron', () => {
  it('ejecuta la tarea según la expresión cron configurada', async () => {
    const job = vi.fn().mockResolvedValue({ vencidos: 0 });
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
    const job = vi.fn().mockResolvedValue({ vencidos: 2 });
    const task = startExpirationScheduler({ config: testConfig({ ENABLE_CRON: 'true' }), logger: silentLogger, job, runOnStart: true });
    try {
      await vi.waitFor(() => expect(job).toHaveBeenCalledTimes(1), { timeout: 1000, interval: 20 });
    } finally {
      task.destroy();
    }
  });

  it('SEED_ON_START crea el primer curso y le carga el contenido (en borrador) solo si la base no tiene módulos', async () => {
    const { seedCourseIfEmpty } = await import('../src/services/catalog.service.js');
    const config = testConfig();
    const primera = await seedCourseIfEmpty({ config, logger: silentLogger });
    expect(primera.creados).toBeGreaterThan(0);
    const total = await Modulo.countDocuments();
    expect(total).toBe(primera.creados);
    const curso = await Curso.findOne({}).lean();
    expect(curso).toMatchObject({ titulo: config.curso.titulo, publicado: true });
    const primero = await Modulo.findOne({ orden: 1 }).lean();
    expect(primero.publicado).toBe(false);
    expect(String(primero.curso)).toBe(String(curso._id));
    expect(primero.preguntas.every((p) => p.opciones.filter((o) => o.correcta).length === 1)).toBe(true);
    expect(await seedCourseIfEmpty({ config, logger: silentLogger })).toBeNull();
    expect(await Modulo.countDocuments()).toBe(total);
  });

  it('los módulos de ejemplo (npm run seed) tienen video local y preguntas válidas', async () => {
    const { syncCatalog } = await import('../src/services/catalog.service.js');
    const curso = await cursoDePrueba();
    const { cargados } = await syncCatalog({ curso });
    expect(cargados).toBeGreaterThan(0);
    const ejemplo = await Modulo.findOne({ orden: 1 }).lean();
    expect(ejemplo).toMatchObject({ publicado: true, video: { proveedor: 'local', estado: 'listo' } });
    expect(String(ejemplo.curso)).toBe(String(curso._id));
    expect(ejemplo.preguntas.every((p) => p.opciones.filter((o) => o.correcta).length === 1)).toBe(true);
  });

  it('migración: el rol "usuario" de la versión anterior pasa a "alumno"', async () => {
    const { runMigrations } = await import('../src/services/migrations.js');
    await User.collection.insertOne({ nombre: 'Viejo', email: 'viejo@x.com', rol: 'usuario', activo: true, proveedores: [] });
    await runMigrations({ config: testConfig(), logger: silentLogger });
    expect((await User.findOne({ email: 'viejo@x.com' })).rol).toBe('alumno');
    // Sin datos de la versión de un solo curso no crea ningún curso.
    expect(await Curso.countDocuments()).toBe(0);
  });

  it('migración a varios cursos: crea el curso con los ajustes anteriores y le pasa módulos, pagos y accesos', async () => {
    const { runMigrations } = await import('../src/services/migrations.js');
    const now = new Date();
    await Ajustes.create({ _id: AJUSTES_ID, titulo: 'Capacitación en Manejo Preventivo', precio: 2490, moneda: 'UYU', dias_acceso: 120 });
    const modulo = await Modulo.create({ titulo: 'Introducción', orden: 1, publicado: true });
    const vigenteHasta = addDays(now, 40);
    const vigente = await User.create({ nombre: 'V', email: 'v@x.com', proveedores: ['local'], fecha_expiracion: vigenteHasta });
    // La versión anterior desactivaba la cuenta al vencer: se reactiva (ahora vence solo el acceso).
    const vencido = await User.create({
      nombre: 'E',
      email: 'e@x.com',
      proveedores: ['local'],
      fecha_expiracion: addDays(now, -10),
      activo: false,
      fecha_desactivacion: addDays(now, -9),
    });
    // Desactivada a mano por un admin (antes de vencer): sigue desactivada.
    const bloqueada = await User.create({
      nombre: 'B',
      email: 'b@x.com',
      proveedores: ['local'],
      fecha_expiracion: addDays(now, 30),
      activo: false,
      fecha_desactivacion: addDays(now, -1),
    });
    await Pago.create({
      usuario: vigente._id,
      email: 'v@x.com',
      concepto: 'Curso',
      monto: 2490,
      moneda: 'UYU',
      dias_acceso: 120,
      estado: 'aprobado',
    });

    await runMigrations({ config: testConfig(), logger: silentLogger });

    const cursos = await Curso.find({}).lean();
    expect(cursos).toHaveLength(1);
    const curso = cursos[0];
    expect(curso).toMatchObject({
      slug: 'capacitacion-en-manejo-preventivo',
      titulo: 'Capacitación en Manejo Preventivo',
      precio: 2490,
      dias_acceso: 120,
      gratis: false,
      publicado: true,
    });
    expect(String((await Modulo.findById(modulo._id)).curso)).toBe(String(curso._id));
    expect(String((await Pago.findOne({}).lean()).curso)).toBe(String(curso._id));

    const accesos = await Acceso.find({}).sort({ fecha_expiracion: 1 }).lean();
    expect(accesos).toHaveLength(3);
    expect(accesos.every((a) => a.origen === 'migracion' && String(a.curso) === String(curso._id))).toBe(true);
    expect((await Acceso.findOne({ usuario: vigente._id }).lean()).fecha_expiracion).toEqual(vigenteHasta);
    expect(await User.countDocuments({ fecha_expiracion: { $ne: null } })).toBe(0);
    expect((await User.findById(vencido._id)).activo).toBe(true);
    expect((await User.findById(bloqueada._id)).activo).toBe(false);

    // Idempotente: una segunda ejecución no cambia nada.
    await runMigrations({ config: testConfig(), logger: silentLogger });
    expect(await Curso.countDocuments()).toBe(1);
    expect(await Acceso.countDocuments()).toBe(3);
  });

  it('migración a varios cursos: varias instancias de la API a la vez crean un solo curso', async () => {
    const { runMigrations } = await import('../src/services/migrations.js');
    await Modulo.create({ titulo: 'Introducción', orden: 1 });
    for (let i = 0; i < 3; i += 1) {
      await User.create({ nombre: `U${i}`, email: `u${i}@x.com`, proveedores: ['local'], fecha_expiracion: addDays(new Date(), 10 + i) });
    }
    const config = testConfig({ CURSO_TITULO: 'Curso concurrente' });
    const resultados = await Promise.allSettled([1, 2, 3].map(() => runMigrations({ config, logger: silentLogger })));
    expect(resultados.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(await Curso.find({}).lean()).toEqual([expect.objectContaining({ slug: 'curso-concurrente' })]);
    expect(await Acceso.countDocuments()).toBe(3);
    expect(await Modulo.countDocuments({ curso: null })).toBe(0);
  });
});
