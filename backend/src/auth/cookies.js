import { DAY_MS } from '../utils/dates.js';

function baseCookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.session.secure,
    sameSite: config.session.sameSite,
    path: '/',
    ...(config.session.domain ? { domain: config.session.domain } : {}),
  };
}

export function setSessionCookie(res, token, config) {
  res.cookie(config.session.cookieName, token, { ...baseCookieOptions(config), maxAge: config.session.days * DAY_MS });
}

export function clearSessionCookie(res, config) {
  res.clearCookie(config.session.cookieName, baseCookieOptions(config));
}

export { baseCookieOptions };
