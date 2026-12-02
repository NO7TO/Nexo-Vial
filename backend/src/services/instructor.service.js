// Instructores (escuelas o instructores de manejo): compran accesos a un curso («cupos») para sus
// alumnos, los anotan con nombre y email, y ven el avance de ellos en esos cursos.
// - Al anotar a alguien sin cuenta se le crea una, pendiente de activación, y se le manda una
//   invitación para que elija su contraseña. Si ya tenía cuenta, solo se le suma el curso.
// - Cada alumno anotado en un curso pago usa un cupo, que le da los días de acceso del curso.
import { Acceso, Cupo, Curso, Modulo, Pago, Progreso, User, Vinculo, sePuedeComprar } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { checkCourseAccess } from './access.service.js';
import { buildCourseState, serializeProgress, summarizeCourse } from './course.service.js';
import { restarDias, sumarDias } from './cursos.service.js';
import { cursoAsignadoEmail, invitacionEmail } from './email.service.js';

/** Las invitaciones duran más que «¿Olvidaste tu contraseña?»: la persona no las está esperando. */
export const INVITACION_MINUTOS = 7 * 24 * 60;
export const MAX_ALUMNOS_POR_VEZ = 50;
export const MAX_CUPOS_POR_COMPRA = 200;

const id = (v) => String(v?._id ?? v);

/** Cuántos cupos de cada curso tiene el instructor: { [cursoId]: { disponibles, asignados } }. */
export async function cuposPorCurso(instructorId) {
  const cupos = await Cupo.find({ instructor: instructorId, estado: { $ne: 'anulado' } }, { curso: 1, estado: 1 }).lean();
  const r = {};
  for (const c of cupos) {
    const k = id(c.curso);
    r[k] ??= { disponibles: 0, asignados: 0 };
    if (c.estado === 'disponible') r[k].disponibles += 1;
    else r[k].asignados += 1;
  }
  return r;
}

export function createInstructorService({ config, mailer, passwords, logger }) {
  /** Busca la cuenta por email o crea una nueva, pendiente de activación. */
  async function cuentaDelAlumno({ nombre, email }) {
    const existente = await User.findOne({ email }).setOptions({ sanitizeFilter: true });
    if (existente) return existente;
    try {
      return await User.create({ nombre, email, proveedores: [], pendiente_activacion: true });
    } catch (err) {
      // La creó otro pedido al mismo tiempo (índice único de email).
      if (err?.code === 11000) {
        const otra = await User.findOne({ email }).setOptions({ sanitizeFilter: true });
        if (otra) return otra;
      }
      throw err;
    }
  }

  async function vincular(instructorId, alumnoId, cursoId, reintento = false) {
    try {
      await Vinculo.updateOne({ instructor: instructorId, alumno: alumnoId }, { $addToSet: { cursos: cursoId } }, { upsert: true });
    } catch (err) {
      if (err?.code !== 11000 || reintento) throw err;
      await vincular(instructorId, alumnoId, cursoId, true);
    }
  }

  /** Toma un cupo disponible del instructor para ese curso (el más antiguo); null si no quedan. */
  const reservarCupo = (instructorId, cursoId, now) =>
    Cupo.findOneAndUpdate(
      { instructor: instructorId, curso: cursoId, estado: 'disponible' },
      { $set: { estado: 'asignado', asignado_en: now } },
      { sort: { creado_en: 1, _id: 1 }, returnDocument: 'after' },
    );

  /** Emails a los alumnos anotados (en segundo plano: el pedido no espera al servidor de correo). */
  async function avisar(instructor, avisos) {
    for (const { alumno, curso, dias } of avisos) {
      try {
        if (alumno.pendiente_activacion) {
          const vinculo = await Vinculo.findOne({ instructor: instructor._id, alumno: alumno._id }).populate('cursos', 'titulo').lean();
          const cursos = vinculo?.cursos?.map((c) => c.titulo) ?? [curso.titulo];
          const { url } = await passwords.crearEnlace(alumno, INVITACION_MINUTOS);
          await mailer.send({
            to: alumno.email,
            ...invitacionEmail({ nombre: alumno.nombre, instructor: instructor.nombre, cursos, url, minutos: INVITACION_MINUTOS }),
          });
        } else {
          await mailer.send({
            to: alumno.email,
            ...cursoAsignadoEmail({
              nombre: alumno.nombre,
              instructor: instructor.nombre,
              curso: curso.titulo,
              dias,
              url: `${config.frontendUrl}/app/cursos/${curso.slug}`,
            }),
          });
        }
      } catch (err) {
        logger?.error('No se pudo mandar el email al alumno anotado', { userId: alumno.id, err });
      }
    }
  }

  /**
   * Anota alumnos en un curso: crea las cuentas nuevas, los vincula al instructor, a cada uno le
   * asigna un cupo (`tomarCupo` devuelve uno ya asignado, o null si no quedan) y les avisa por
   * email. En un curso gratis no se usan cupos. Devuelve los anotados y los que quedaron sin cupo.
   */
  async function inscribir({ instructor, curso, alumnos, tomarCupo, now = new Date() }) {
    const inscriptos = [];
    const sinCupo = [];
    const avisos = [];
    for (const datos of alumnos) {
      const cupo = tomarCupo ? await tomarCupo() : null;
      if (tomarCupo && !cupo) {
        sinCupo.push(datos);
        continue;
      }
      try {
        const alumno = await cuentaDelAlumno(datos);
        await vincular(instructor._id, alumno._id, curso._id);
        let acceso = null;
        if (cupo) {
          acceso = await sumarDias({ usuario: alumno._id, curso: curso._id, dias: cupo.dias_acceso, origen: 'instructor', now });
          await Cupo.updateOne({ _id: cupo._id }, { $set: { alumno: alumno._id, acceso_hasta: acceso.fecha_expiracion } });
        }
        inscriptos.push({
          id: alumno.id,
          nombre: alumno.nombre,
          email: alumno.email,
          pendiente_activacion: Boolean(alumno.pendiente_activacion),
          acceso_hasta: acceso?.fecha_expiracion ?? null,
        });
        avisos.push({ alumno, curso, dias: cupo?.dias_acceso ?? curso.dias_acceso });
      } catch (err) {
        // El cupo vuelve a quedar disponible si no se pudo anotar al alumno.
        if (cupo) await Cupo.updateOne({ _id: cupo._id, alumno: null }, { $set: { estado: 'disponible', asignado_en: null } });
        throw err;
      }
    }
    if (avisos.length && mailer.enabled) void avisar(instructor, avisos);
    if (inscriptos.length) {
      logger?.info('Alumnos anotados por un instructor', { instructor: instructor.id, curso: curso.id, cantidad: inscriptos.length });
    }
    return { inscriptos, sinCupo };
  }

  /** Vínculo con el alumno; 404 si no es alumno de este instructor. */
  async function vinculoDe(instructor, alumnoId) {
    const vinculo = await Vinculo.findOne({ instructor: instructor._id, alumno: alumnoId });
    if (!vinculo) throw new HttpError(404, 'No encontramos a ese alumno entre los tuyos.', { code: 'alumno_no_encontrado' });
    const alumno = await User.findById(alumnoId);
    if (!alumno) throw new HttpError(404, 'No encontramos a ese alumno entre los tuyos.', { code: 'alumno_no_encontrado' });
    return { vinculo, alumno };
  }

  function exigirPendiente(alumno) {
    if (!alumno.pendiente_activacion) {
      throw new HttpError(
        409,
        'Ya activó su cuenta: entra con su email y su contraseña. Si se la olvidó, que use «¿Olvidaste tu contraseña?».',
        {
          code: 'cuenta_activa',
        },
      );
    }
  }

  const serializeAlumno = (u) => ({
    id: id(u),
    nombre: u.nombre,
    email: u.email,
    pendiente_activacion: Boolean(u.pendiente_activacion),
    activo: Boolean(u.activo),
    ultimo_login: u.ultimo_login ?? null,
  });

  return {
    cuentaDelAlumno,

    /** Lo que ve el instructor: cursos con sus cupos, sus alumnos con el avance y los pagos en curso. */
    async resumen(instructor, { now = new Date() } = {}) {
      const [cursos, cupos, vinculos] = await Promise.all([
        Curso.find({ publicado: true }).sort({ orden: 1, creado_en: 1 }).lean(),
        cuposPorCurso(instructor._id),
        Vinculo.find({ instructor: instructor._id }).sort({ creado_en: -1 }).limit(1000).lean(),
      ]);
      const alumnoIds = vinculos.map((v) => v.alumno);
      const cursoIds = [...new Set(vinculos.flatMap((v) => v.cursos.map(String)))];
      const [usuarios, accesos, modulos] = await Promise.all([
        User.find({ _id: { $in: alumnoIds } }).lean(),
        Acceso.find({ usuario: { $in: alumnoIds }, curso: { $in: cursoIds } }).lean(),
        Modulo.find({ curso: { $in: cursoIds }, publicado: true }, { curso: 1, preguntas: 1, orden: 1 })
          .sort({ orden: 1 })
          .lean(),
      ]);
      const progresos = await Progreso.find({ usuario: { $in: alumnoIds }, modulo: { $in: modulos.map((m) => m._id) } }).lean();

      const porCurso = new Map();
      for (const m of modulos) porCurso.set(id(m.curso), [...(porCurso.get(id(m.curso)) ?? []), m]);
      const progresosDe = new Map();
      for (const p of progresos) progresosDe.set(id(p.usuario), [...(progresosDe.get(id(p.usuario)) ?? []), p]);
      const accesoDe = new Map(accesos.map((a) => [`${id(a.usuario)}:${id(a.curso)}`, a]));
      const usuarioDe = new Map(usuarios.map((u) => [id(u), u]));
      const cursoDe = new Map((await Curso.find({ _id: { $in: cursoIds } }).lean()).map((c) => [id(c), c]));

      const alumnos = vinculos
        .filter((v) => usuarioDe.has(id(v.alumno)))
        .map((v) => {
          const u = usuarioDe.get(id(v.alumno));
          return {
            ...serializeAlumno(u),
            cursos: v.cursos
              .filter((c) => cursoDe.has(id(c)))
              .map((c) => {
                const curso = cursoDe.get(id(c));
                const resumenCurso = summarizeCourse(buildCourseState(porCurso.get(id(c)) ?? [], progresosDe.get(id(u)) ?? []));
                return {
                  id: id(curso),
                  slug: curso.slug,
                  titulo: curso.titulo,
                  acceso: checkCourseAccess(u, curso, accesoDe.get(`${id(u)}:${id(c)}`), now),
                  aprobados: resumenCurso.aprobados,
                  total: resumenCurso.total,
                };
              }),
          };
        });

      // Pagos que Mercado Pago todavía no aprobó (por ejemplo, en efectivo en Abitab o Redpagos).
      const enCurso = await Pago.find({
        usuario: instructor._id,
        tipo: 'cupos',
        $or: [{ estado: 'en_proceso' }, { estado: 'pendiente', payment_id: { $exists: true } }],
      })
        .sort({ creado_en: -1 })
        .limit(20)
        .populate('curso', 'titulo')
        .lean();

      return {
        cursos: cursos.map((c) => ({
          id: id(c),
          slug: c.slug,
          titulo: c.titulo,
          gratis: Boolean(c.gratis),
          precio: c.precio ?? 0,
          moneda: c.moneda ?? 'UYU',
          dias_acceso: c.dias_acceso ?? 90,
          se_puede_comprar: sePuedeComprar(c),
          cupos_disponibles: cupos[id(c)]?.disponibles ?? 0,
          cupos_asignados: cupos[id(c)]?.asignados ?? 0,
        })),
        alumnos,
        pagos_en_curso: enCurso.map((p) => ({
          id: id(p),
          curso: p.curso?.titulo ?? null,
          cantidad: p.cantidad,
          alumnos: (p.alumnos ?? []).map((a) => a.nombre),
          estado: p.estado,
          creado_en: p.creado_en,
        })),
        pagos_habilitados: config.mercadopago.enabled,
        email_habilitado: mailer.enabled,
      };
    },

    /**
     * Anota alumnos usando los cupos disponibles (o sin cupos, si el curso es gratis). Los que no
     * alcanzan a tener cupo vuelven en `sinCupo`, para pagarlos.
     */
    async inscribirConCupos({ instructor, curso, alumnos, now = new Date() }) {
      const tomarCupo = curso.gratis ? null : () => reservarCupo(instructor._id, curso._id, now);
      return inscribir({ instructor, curso, alumnos, tomarCupo, now });
    },

    /** Pago de cupos aprobado: crea los cupos e inscribe a los alumnos que se anotaron al pagar. */
    async aplicarPagoAprobado(pago, now = new Date()) {
      const [instructor, curso] = await Promise.all([pago.usuario ? User.findById(pago.usuario) : null, Curso.findById(pago.curso)]);
      if (!instructor || !curso) {
        logger?.error('Pago de cupos aprobado sin instructor o sin curso', { pagoId: id(pago) });
        return;
      }
      const base = { instructor: instructor._id, curso: curso._id, dias_acceso: pago.dias_acceso, origen: 'compra', pago: pago._id };
      const alumnos = pago.alumnos ?? [];
      const libres = Math.max(0, pago.cantidad - alumnos.length);
      if (libres > 0) await Cupo.insertMany(Array.from({ length: libres }, () => ({ ...base })));
      if (alumnos.length > 0) {
        // Cada alumno anotado al pagar usa uno de los cupos de este pago.
        const tomarCupo = () => Cupo.create({ ...base, estado: 'asignado', asignado_en: now });
        await inscribir({ instructor, curso, alumnos, tomarCupo, now });
      }
      logger?.info('Cupos habilitados por pago aprobado', { pagoId: id(pago), instructor: instructor.id, cupos: pago.cantidad });
    },

    /** Reembolso de un pago de cupos: se anulan sus cupos y a los alumnos se les descuentan esos días. */
    async anularPago(pago, now = new Date()) {
      const cupos = await Cupo.find({ pago: pago._id, estado: { $ne: 'anulado' } });
      for (const c of cupos) {
        if (c.estado === 'asignado' && c.alumno) await restarDias({ usuario: c.alumno, curso: c.curso, dias: c.dias_acceso, now });
      }
      await Cupo.updateMany({ pago: pago._id, estado: { $ne: 'anulado' } }, { $set: { estado: 'anulado', anulado_en: now } });
      logger?.warn('Cupos anulados por reembolso', { pagoId: id(pago), cupos: cupos.length });
    },

    /** Avance de un alumno en los cursos en los que lo anotó este instructor. */
    async alumno(instructor, alumnoId, { now = new Date() } = {}) {
      const { vinculo, alumno } = await vinculoDe(instructor, alumnoId);
      const cursos = await Curso.find({ _id: { $in: vinculo.cursos } })
        .sort({ orden: 1, creado_en: 1 })
        .lean();
      const [accesos, modulos] = await Promise.all([
        Acceso.find({ usuario: alumno._id, curso: { $in: cursos.map((c) => c._id) } }).lean(),
        Modulo.find({ curso: { $in: cursos.map((c) => c._id) }, publicado: true })
          .sort({ orden: 1, creado_en: 1 })
          .lean(),
      ]);
      const progresos = await Progreso.find({ usuario: alumno._id, modulo: { $in: modulos.map((m) => m._id) } }).lean();
      return {
        alumno: serializeAlumno(alumno),
        email_habilitado: mailer.enabled,
        cursos: cursos.map((curso) => {
          const states = buildCourseState(
            modulos.filter((m) => id(m.curso) === id(curso)),
            progresos,
          );
          return {
            curso: { id: id(curso), slug: curso.slug, titulo: curso.titulo },
            acceso: checkCourseAccess(
              alumno,
              curso,
              accesos.find((a) => id(a.curso) === id(curso)),
              now,
            ),
            resumen: summarizeCourse(states),
            modulos: states.map((s, i) => ({
              id: id(s.modulo),
              orden: i + 1,
              titulo: s.modulo.titulo,
              estado: s.estado,
              progreso: serializeProgress(s.progreso),
            })),
          };
        }),
      };
    },

    /** Invitación de un alumno que todavía no activó su cuenta: se la reenvía o devuelve el enlace. */
    async invitacion(instructor, alumnoId, { enviar }) {
      const { vinculo, alumno } = await vinculoDe(instructor, alumnoId);
      exigirPendiente(alumno);
      if (enviar) {
        if (!mailer.enabled) {
          throw new HttpError(503, 'El envío de emails no está configurado: copiá el enlace y mandáselo vos.', {
            code: 'email_no_configurado',
          });
        }
        const cursos = await Curso.find({ _id: { $in: vinculo.cursos } }, { titulo: 1 }).lean();
        const { url, expira_en } = await passwords.crearEnlace(alumno, INVITACION_MINUTOS);
        await mailer.send({
          to: alumno.email,
          ...invitacionEmail({
            nombre: alumno.nombre,
            instructor: instructor.nombre,
            cursos: cursos.map((c) => c.titulo),
            url,
            minutos: INVITACION_MINUTOS,
          }),
        });
        return { enviado: true, email: alumno.email, expira_en };
      }
      return passwords.crearEnlace(alumno, INVITACION_MINUTOS);
    },

    /** Corrige el nombre o el email de un alumno que todavía no activó su cuenta (por ejemplo, un error al escribirlo). */
    async corregir(instructor, alumnoId, { nombre, email }) {
      const { vinculo, alumno } = await vinculoDe(instructor, alumnoId);
      exigirPendiente(alumno);
      const cambiaEmail = Boolean(email) && email !== alumno.email;
      if (cambiaEmail) {
        // `email` ya viene validado como texto: el filtro no admite operadores.
        if (await User.exists({ email: String(email), _id: { $ne: alumno._id } })) {
          throw new HttpError(409, 'Ya hay otra cuenta con ese email.', {
            code: 'email_en_uso',
            details: { email: ['Ya hay otra cuenta con ese email.'] },
          });
        }
        alumno.email = email;
        // El enlace que se mandó al email equivocado deja de servir.
        alumno.reset = undefined;
      }
      if (nombre) alumno.nombre = nombre;
      await alumno.save();
      if (cambiaEmail && mailer.enabled) {
        const curso = await Curso.findOne({ _id: { $in: vinculo.cursos } }).lean();
        if (curso) void avisar(instructor, [{ alumno, curso, dias: curso.dias_acceso }]);
      }
      return { alumno: serializeAlumno(alumno), email_enviado: cambiaEmail && mailer.enabled };
    },

    /** Cupos que un admin agrega (por ejemplo, pagados por transferencia) o quita de un instructor. */
    async agregarCupos({ instructor, curso, cantidad }) {
      await Cupo.insertMany(
        Array.from({ length: cantidad }, () => ({
          instructor: instructor._id,
          curso: curso._id,
          dias_acceso: curso.dias_acceso,
          origen: 'admin',
        })),
      );
      return cuposPorCurso(instructor._id);
    },

    async quitarCupos({ instructor, curso, cantidad, now = new Date() }) {
      const libres = await Cupo.find({ instructor: instructor._id, curso: curso._id, estado: 'disponible' }, { _id: 1 })
        .sort({ creado_en: -1 })
        .limit(cantidad)
        .lean();
      await Cupo.updateMany(
        { _id: { $in: libres.map((c) => c._id) }, estado: 'disponible' },
        { $set: { estado: 'anulado', anulado_en: now } },
      );
      return { quitados: libres.length, cupos: await cuposPorCurso(instructor._id) };
    },
  };
}

/** Al eliminar una cuenta: se borran sus vínculos y, si era instructor, sus cupos sin usar. */
export async function limpiarInstructoresDe(userIds) {
  await Vinculo.deleteMany({ $or: [{ instructor: { $in: userIds } }, { alumno: { $in: userIds } }] });
  await Cupo.deleteMany({ instructor: { $in: userIds }, estado: 'disponible' });
  await Cupo.updateMany({ instructor: { $in: userIds } }, { $set: { instructor: null } });
  await Cupo.updateMany({ alumno: { $in: userIds } }, { $set: { alumno: null } });
}
