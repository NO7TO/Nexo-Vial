// Datos institucionales que se muestran en la landing, el pie y la política de privacidad.
// ⚠ Completá los valores marcados con "COMPLETAR" antes de publicar el sitio.
export const SITE = {
  marca: 'S.A.C.SE.VI.',
  nombreCorto: 'SACSEVI',
  nombreCompleto: 'Servicio de Asesoramiento y Capacitación en Seguridad Vial',
  diasDeAcceso: 90,

  contacto: {
    email: 'contacto@sacsevi.example', // COMPLETAR
    telefono: '', // COMPLETAR, ej. '+598 99 123 456'
    whatsapp: '', // COMPLETAR, solo números con código de país, ej. '59899123456'
    ciudad: '', // COMPLETAR, ej. 'Montevideo, Uruguay'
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
    razonSocial: '[Razón social de SACSEVI]', // COMPLETAR
    identificacionFiscal: '[RUT / CIF]', // COMPLETAR
    domicilio: '[Domicilio legal]', // COMPLETAR
    emailPrivacidad: 'privacidad@sacsevi.example', // COMPLETAR
    actualizada: '15 de octubre de 2026',
  },
};

export const contactHref = `mailto:${SITE.contacto.email}?subject=${encodeURIComponent('Consulta desde el sitio de SACSEVI')}`;
export const renewHref = `mailto:${SITE.contacto.email}?subject=${encodeURIComponent('Renovación de acceso a los videos de SACSEVI')}`;
