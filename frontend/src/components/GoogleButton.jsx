import { useState } from 'react';
import '@fontsource/google-sans/latin-500.css';
import { api } from '../api/client.js';

/**
 * Botón "Continuar con Google" según las guías de marca de Google Identity:
 * tema claro (#FFFFFF, borde #747775 de 1 px, texto #1F1F1F), Google Sans Medium 14/20,
 * 12 px antes del logo, 10 px entre logo y texto, 12 px al final, logo "G" estándar a color.
 *
 * El logo es el archivo oficial de Google (public/brand/google-g.png): se descarga con
 * `npm run brand:google`. No se debe redibujar ni cambiar de color.
 *
 * Es un enlace (no un fetch): el navegador va a la API, que redirige a Google (Passport).
 */
export function GoogleButton({ label = 'Continuar con Google', href = api.googleLoginUrl }) {
  const [logoOk, setLogoOk] = useState(true);
  return (
    <a className="gsi-button" href={href}>
      <span className="gsi-button__state" aria-hidden="true" />
      <span className="gsi-button__content">
        {logoOk ? (
          <img className="gsi-button__icon" src="/brand/google-g.png" alt="" width="18" height="18" onError={() => setLogoOk(false)} />
        ) : null}
        <span className="gsi-button__label">{label}</span>
      </span>
    </a>
  );
}
