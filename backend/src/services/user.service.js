import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';

let dummyHash;
/** Hash ficticio para que un email inexistente tarde lo mismo que una contraseña incorrecta. */
function getDummyHash(rounds) {
  dummyHash ??= bcrypt.hashSync('nexovial-dummy-password', rounds);
  return dummyHash;
}

export function createUserService(config) {
  return {
    async registerLocal({ nombre, email, password }) {
      const existing = await User.findOne({ email }).select('pendiente_activacion').setOptions({ sanitizeFilter: true }).lean();
      if (existing?.pendiente_activacion) {
        throw new HttpError(
          409,
          'Ya tenés una cuenta: te anotó tu instructor. Activala con el enlace que te mandamos por email o pedí uno nuevo en «¿Olvidaste tu contraseña?».',
          { code: 'cuenta_invitada' },
        );
      }
      if (existing) {
        throw new HttpError(409, 'Ya existe una cuenta con ese email. Probá iniciar sesión.', { code: 'email_en_uso' });
      }
      const now = new Date();
      try {
        return await User.create({
          nombre,
          email,
          password_hash: await bcrypt.hash(password, config.bcryptRounds),
          proveedores: ['local'],
          ultimo_login: now,
          privacidad: { version: config.privacyPolicyVersion, aceptada_en: now },
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new HttpError(409, 'Ya existe una cuenta con ese email. Probá iniciar sesión.', { code: 'email_en_uso' });
        }
        throw err;
      }
    },

    async authenticateLocal({ email, password }) {
      const user = await User.findOne({ email }).select('+password_hash').setOptions({ sanitizeFilter: true });
      if (!user?.password_hash) {
        await bcrypt.compare(password, getDummyHash(config.bcryptRounds));
        if (user?.google_id) {
          throw new HttpError(401, 'Esta cuenta se creó con Google. Usá «Continuar con Google».', { code: 'usar_google' });
        }
        if (user) {
          // Cuenta que creó un instructor al anotar a la persona: todavía no eligió su contraseña.
          throw new HttpError(
            401,
            'Todavía no activaste tu cuenta. Usá el enlace del email de invitación o pedí uno nuevo en «¿Olvidaste tu contraseña?».',
            { code: 'cuenta_sin_activar' },
          );
        }
        throw new HttpError(401, 'Email o contraseña incorrectos.', { code: 'credenciales_invalidas' });
      }
      const ok = await bcrypt.compare(password, user.password_hash);
      if (!ok) throw new HttpError(401, 'Email o contraseña incorrectos.', { code: 'credenciales_invalidas' });

      user.ultimo_login = new Date();
      await user.save();
      return user;
    },

    /**
     * Alta o ingreso con Google. Busca por google_id; si no existe, vincula una cuenta local
     * con el mismo email (solo si Google lo marca como verificado) o crea un usuario nuevo
     * (sin acceso al curso hasta que lo compre).
     */
    async findOrCreateGoogleUser(profile) {
      const googleId = profile?.id;
      const emailInfo = profile?.emails?.[0];
      const email = emailInfo?.value?.trim().toLowerCase();
      const verified = emailInfo?.verified === true || emailInfo?.verified === 'true';
      if (!googleId) throw new HttpError(400, 'Google no devolvió un identificador de usuario.', { code: 'google_sin_id' });

      const now = new Date();
      const byGoogle = await User.findOne({ google_id: googleId });
      if (byGoogle) {
        byGoogle.ultimo_login = now;
        await byGoogle.save();
        return byGoogle;
      }

      if (!email) throw new HttpError(400, 'Google no devolvió un email.', { code: 'google_sin_email' });

      const byEmail = await User.findOne({ email });
      if (byEmail) {
        if (!verified) {
          throw new HttpError(409, 'Ya existe una cuenta con ese email.', { code: 'google_email_no_verificado' });
        }
        byEmail.google_id = googleId;
        if (!byEmail.proveedores.includes('google')) byEmail.proveedores.push('google');
        // Una cuenta que creó un instructor queda activada al entrar con Google (que verificó el email).
        byEmail.pendiente_activacion = false;
        if (!byEmail.privacidad?.aceptada_en) byEmail.privacidad = { version: config.privacyPolicyVersion, aceptada_en: now };
        byEmail.ultimo_login = now;
        await byEmail.save();
        return byEmail;
      }

      try {
        return await User.create({
          nombre: (profile.displayName || email.split('@')[0]).slice(0, 80),
          email,
          google_id: googleId,
          proveedores: ['google'],
          ultimo_login: now,
          privacidad: { version: config.privacyPolicyVersion, aceptada_en: now },
        });
      } catch (err) {
        // Dos callbacks simultáneos para el mismo usuario: devolvemos el que ganó la carrera.
        if (err?.code === 11000) {
          const again = await User.findOne({ google_id: googleId });
          if (again) return again;
        }
        throw err;
      }
    },
  };
}
