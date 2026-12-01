/**
 * Los emails de ADMIN_EMAILS reciben el rol admin la primera vez que se los ve con sesión.
 * Sirve para crear el primer administrador sin acceso a una terminal.
 */
export async function applyAdminBootstrap(user, config) {
  if (!user || user.rol === 'admin' || !config.adminEmails?.length) return user;
  if (!config.adminEmails.includes(user.email)) return user;
  user.rol = 'admin';
  await user.save();
  return user;
}
