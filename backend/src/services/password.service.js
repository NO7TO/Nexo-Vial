// Contraseñas: enlaces para restablecerlas (un solo uso, vencen) y cambio de contraseña.
// En la base se guarda solo el hash SHA-256 del token: quien lea la base no puede usar los enlaces.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { activarCuentaEmail, resetPasswordEmail } from './email.service.js';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function createPasswordService({ config, mailer, logger }) {
  /**
   * Crea un enlace nuevo (invalida el anterior) que vence en `minutos`. Las cuentas que creó un
   * instructor y todavía no se activaron van a /activar (misma página, otro texto).
   */
  async function crearEnlace(user, minutos) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    user.reset = { hash: sha256(token), expira: new Date(now.getTime() + minutos * 60_000), pedido_en: now };
    await user.save();
    const ruta = user.pendiente_activacion ? 'activar' : 'restablecer';
    // El token va en el fragmento (#): el navegador no lo manda a ningún servidor, así que no queda
    // en los registros de acceso del hosting ni de proxies intermedios.
    return { url: `${config.frontendUrl}/${ruta}#token=${token}`, expira_en: user.reset.expira };
  }

  async function enviarEnlace(user, minutos) {
    const { url, expira_en } = await crearEnlace(user, minutos);
    const plantilla = user.pendiente_activacion ? activarCuentaEmail : resetPasswordEmail;
    await mailer.send({ to: user.email, ...plantilla({ nombre: user.nombre, url, minutos }) });
    return { expira_en };
  }

  return {
    crearEnlace,
    enviarEnlace,

    /**
     * «¿Olvidaste tu contraseña?». No dice si el email existe: se responde igual y el envío
     * sigue en segundo plano (así también tarda lo mismo). Un pedido por minuto como máximo.
     */
    async pedirPorEmail(email) {
      const user = await User.findOne({ email }).setOptions({ sanitizeFilter: true });
      if (!user) return;
      if (user.reset?.pedido_en && Date.now() - user.reset.pedido_en.getTime() < 60_000) return;
      enviarEnlace(user, config.email.resetMinutes)
        .then(() => logger?.info('Enlace para restablecer la contraseña enviado', { userId: user.id }))
        .catch((err) => logger?.error('No se pudo enviar el email para restablecer la contraseña', { userId: user.id, err }));
    },

    /** Usuario dueño de un enlace vigente (o null si no existe, venció o ya se usó). */
    async usuarioDelToken(token) {
      if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
      return User.findOne({ 'reset.hash': sha256(token), 'reset.expira': { $gt: new Date() } }).select('+reset.hash');
    },

    /** Pone la contraseña nueva, invalida el enlace y cierra todas las sesiones abiertas. */
    async cambiar(user, password) {
      user.password_hash = await bcrypt.hash(password, config.bcryptRounds);
      if (!user.proveedores.includes('local')) user.proveedores.push('local');
      user.pendiente_activacion = false;
      user.reset = undefined;
      user.sesion_version = (user.sesion_version ?? 0) + 1;
      await user.save();
      return user;
    },

    async verificar(user, password) {
      const conHash = user.password_hash !== undefined ? user : await User.findById(user._id).select('+password_hash');
      return Boolean(conHash?.password_hash) && bcrypt.compare(password, conHash.password_hash);
    },
  };
}
