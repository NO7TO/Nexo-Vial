// Datos institucionales que se muestran en la landing, el pie y la política de privacidad.
// ⚠ Completá los valores marcados con "COMPLETAR" antes de publicar el sitio.
// El precio, la moneda y los días de acceso del curso se cambian desde el panel de admin (Ajustes).
export const SITE = {
  marca: 'Nexo Vial',
  nombreCorto: 'Nexo Vial',
  bajada: 'Instituto de Formación Vial',
  nombreCompleto: 'Nexo Vial · Instituto de Formación Vial',
  eslogan: 'Unimos experiencia, impulsamos el futuro vial',

  contacto: {
    email: 'contacto@nexovial.example', // COMPLETAR
    telefono: '', // COMPLETAR, ej. '+598 99 123 456'
    whatsapp: '', // COMPLETAR, solo números con código de país, ej. '59899123456'
    ciudad: 'Uruguay', // COMPLETAR, ej. 'Montevideo, Uruguay'
  },

  // Dejá vacío lo que no uses: solo se muestran las redes con URL.
  redes: {
    instagram: '',
    facebook: '',
    linkedin: '',
    youtube: '',
  },

  // Datos del responsable del tratamiento para la Política de privacidad.
  legal: {
    razonSocial: '[Razón social de Nexo Vial]', // COMPLETAR
    identificacionFiscal: '[RUT]', // COMPLETAR
    domicilio: '[Domicilio legal]', // COMPLETAR
    emailPrivacidad: 'privacidad@nexovial.example', // COMPLETAR
    actualizada: '1 de diciembre de 2026',
  },
};

const mailto = (asunto) => `mailto:${SITE.contacto.email}?subject=${encodeURIComponent(asunto)}`;

export const contactHref = mailto('Consulta desde el sitio de Nexo Vial');
export const groupHref = mailto('Capacitación para el equipo de mi escuela de conducir');
export const helpHref = mailto('Ayuda con mi cuenta de Nexo Vial');
