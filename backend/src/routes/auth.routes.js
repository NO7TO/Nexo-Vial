import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { setSessionCookie, clearSessionCookie } from '../auth/cookies.js';
import { accountStatus } from '../services/access.service.js';
import { applyAdminBootstrap } from '../services/roles.service.js';
import { HttpError } from '../utils/httpError.js';
import { Vinculo } from '../models/index.js';

const email = z
  .string({ error: 'Ingresá tu email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Ingresá un email válido.' }).max(254, { error: 'El email es demasiado largo.' }));

// bcrypt solo considera los primeros 72 bytes de la contraseña.
const password = z
  .string({ error: 'Ingresá una contraseña.' })
  .min(8, { error: 'La contraseña debe tener al menos 8 caracteres.' })
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, { error: 'La contraseña es demasiado larga (máximo 72 caracteres).' });

export const registerSchema = z.object({
  nombre: z
    .string({ error: 'Ingresá tu nombre.' })
    .trim()
    .min(2, { error: 'Ingresá tu nombre (mínimo 2 caracteres).' })
    .max(80, { error: 'El nombre es demasiado largo.' }),
  email,
  password,
  acepta_privacidad: z.literal(true, { error: 'Para crear la cuenta tenés que aceptar la Política de Privacidad.' }),
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Ingresá tu contraseña.' }).min(1, { error: 'Ingresá tu contraseña.' }).max(200),
});

export { password as passwordSchema };

const olvideSchema = z.object({ email });
const token = z.string({ error: 'Falta el enlace.' }).trim().min(1, { error: 'Falta el enlace.' }).max(100);
const verificarSchema = z.object({ token });
const restablecerSchema = z.object({
  token,
  password,
  // Al activar una cuenta que creó un instructor: la persona confirma su nombre y acepta la política.
  nombre: z.string().trim().min(2, { error: 'Ingresá tu nombre (mínimo 2 caracteres).' }).max(80).optional(),
  acepta_privacidad: z.boolean().optional(),
});

const ENLACE_INVALIDO = () =>
  new HttpError(400, 'El enlace para restablecer la contraseña venció o ya se usó. Pedí uno nuevo.', { code: 'enlace_invalido' });

// Mapea errores de Google a un código que el frontend traduce a un mensaje.
function googleErrorCode(err) {
  if (err?.code === 'google_email_no_verificado') return 'google_email';
  return 'google';
}

export function createAuthRouter({ config, tokens, userService, passwords, mailer, passport, limiters, logger }) {
  const router = Router();
  const front = config.frontendUrl;

  const sendSession = async (res, user, status = 200) => {
    await applyAdminBootstrap(user, config);
    setSessionCookie(res, tokens.signSession(user), config);
    res.status(status).json({ user: user.toPublic(), cuenta: accountStatus(user) });
  };

  router.post('/register', limiters.register, validate(registerSchema), async (req, res) => {
    const user = await userService.registerLocal(req.valid.body);
    logger.info('Usuario registrado con email', { userId: user.id });
    await sendSession(res, user, 201);
  });

  router.post('/login', limiters.login, validate(loginSchema), async (req, res) => {
    const user = await userService.authenticateLocal(req.valid.body);
    await sendSession(res, user);
  });

  // «¿Olvidaste tu contraseña?»: manda un enlace al email. Responde igual exista o no la cuenta.
  router.post('/olvide', limiters.reset, validate(olvideSchema), async (req, res) => {
    if (!mailer.enabled) {
      throw new HttpError(503, 'Por ahora no podemos enviar emails. Escribinos y te ayudamos a recuperar tu cuenta.', {
        code: 'email_no_configurado',
      });
    }
    await passwords.pedirPorEmail(req.valid.body.email);
    res.json({ ok: true, minutos: config.email.resetMinutes });
  });

  // ¿Sigue vigente el enlace? (para no hacer escribir la contraseña nueva en vano). Es POST para que
  // el token nunca viaje en una URL.
  router.post('/restablecer/verificar', limiters.reset, validate(verificarSchema), async (req, res) => {
    const user = await passwords.usuarioDelToken(req.valid.body.token);
    if (!user) return res.json({ valido: false });
    // Cuenta creada por un instructor: se muestra quién la anotó y se pide aceptar la política.
    const vinculo = user.pendiente_activacion
      ? await Vinculo.findOne({ alumno: user._id }).sort({ creado_en: -1 }).populate('instructor', 'nombre').lean()
      : null;
    res.json({
      valido: true,
      email: user.email,
      nombre: user.nombre,
      activacion: Boolean(user.pendiente_activacion),
      requiere_privacidad: !user.privacidad?.aceptada_en,
      instructor: vinculo?.instructor?.nombre ?? null,
    });
  });

  // Contraseña nueva desde el enlace (o primera contraseña de una cuenta invitada): la guarda,
  // cierra las otras sesiones y abre una nueva.
  router.post('/restablecer', limiters.reset, validate(restablecerSchema), async (req, res) => {
    const { nombre, acepta_privacidad: acepta } = req.valid.body;
    const user = await passwords.usuarioDelToken(req.valid.body.token);
    if (!user) throw ENLACE_INVALIDO();
    const now = new Date();
    if (!user.privacidad?.aceptada_en) {
      if (acepta !== true) {
        throw new HttpError(400, 'Para activar la cuenta tenés que aceptar la Política de Privacidad.', {
          code: 'datos_invalidos',
          details: { acepta_privacidad: ['Para activar la cuenta tenés que aceptar la Política de Privacidad.'] },
        });
      }
      user.privacidad = { version: config.privacyPolicyVersion, aceptada_en: now };
    }
    const activacion = Boolean(user.pendiente_activacion);
    if (activacion && nombre) user.nombre = nombre;
    await passwords.cambiar(user, req.valid.body.password);
    user.ultimo_login = now;
    await user.save();
    logger.info(activacion ? 'Cuenta activada (invitación de un instructor)' : 'Contraseña restablecida con un enlace', {
      userId: user.id,
    });
    await sendSession(res, user);
  });

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  // Responde 200 también sin sesión, para que el frontend no registre errores en consola.
  router.get('/me', (req, res) => {
    if (!req.user) return res.json({ user: null, cuenta: null });
    return res.json({ user: req.user.toPublic(), cuenta: accountStatus(req.user) });
  });

  // 1) Inicio del flujo: redirige a la pantalla de consentimiento de Google.
  router.get('/google', (req, res, next) => {
    if (!passport) return res.redirect(`${front}/ingresar?error=google_no_disponible`);
    return passport.authenticate('google', { session: false, prompt: 'select_account' })(req, res, next);
  });

  // 2) Callback: Google vuelve con ?code=...&state=...; se valida y se abre la sesión.
  router.get('/google/callback', (req, res, next) => {
    if (!passport) return res.redirect(`${front}/ingresar?error=google_no_disponible`);
    return passport.authenticate('google', { session: false }, async (err, user, info) => {
      if (err) {
        logger.warn('Error en el callback de Google', { message: err.message, code: err.code });
        return res.redirect(`${front}/ingresar?error=${googleErrorCode(err)}`);
      }
      if (!user) {
        logger.info('Ingreso con Google cancelado o inválido', { motivo: info?.message });
        return res.redirect(`${front}/ingresar?error=google_cancelado`);
      }
      try {
        await applyAdminBootstrap(user, config);
      } catch (bootstrapErr) {
        logger.warn('No se pudo aplicar ADMIN_EMAILS', { err: bootstrapErr });
      }
      setSessionCookie(res, tokens.signSession(user), config);
      // Los instructores empiezan en «Mis alumnos»; el resto, en sus cursos.
      return res.redirect(`${front}${user.rol === 'instructor' ? '/instructor' : '/app'}`);
    })(req, res, next);
  });

  return router;
}
